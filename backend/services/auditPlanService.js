import mongoose from "mongoose";
import { reserveAuditNumber } from "./auditNumberService.js";
import { resolveLeadAuditor, resolveAuditTeam } from "./auditTeam.js";
import { auditQuarterRange } from "../../shared/audit-planning-quarter.mjs";
import { managerAssignments } from "./managerAssignments.js";
import { withAuditWrite, assertAuditHistoryCanBeRemoved } from './legacyAuditWriteBarrier.js';
import { resolvePrakalpaManager, managerDirectory } from "./prakalpaIdentity.js";
import AuditPlan from "../models/AuditPlan.js";
import User from "../models/User.js";
import ScheduledAudit from "../models/ScheduledAudit.js";
import Prakalpa from "../models/Prakalpa.js";
import Location from "../models/Location.js";
import AppError from "../utils/AppError.js";


/*
 * ============================================================
 * Audit Plan jurisdiction
 * ============================================================
 *
 * Planning and operational execution are separate concerns.
 *
 * Super Admin / Admin:
 *   application-wide Audit Plan access.
 *
 * Audit Coordinator:
 *   may read only Audit Plans explicitly assigned to them.
 *
 * Lead Auditor / Auditor:
 *   operational visibility comes from ScheduledAudit.
 *
 * Prakalpa Manager:
 *   visibility belongs to the Report workflow.
 */

const normalizeUserValue = (value) =>
  String(value || "").trim();


const getAuditPlanReadJurisdiction = (user) => {
  if (!user) {
    throw new AppError(
      "Authentication required",
      401
    );
  }

  const role =
    normalizeUserValue(user.role);

  const name =
    normalizeUserValue(user.name);

  if (
    role === "super_admin" ||
    role === "admin"
  ) {
    return {};
  }

  if (role === "audit_coordinator") {
    if (!name) {
      throw new AppError(
        "Authenticated user has no valid identity.",
        403
      );
    }

    return { $or: [{ auditCoordinator: name }, { leadAuditorId: user._id }] };
  }

  if (role === "auditor" && user._id) return { leadAuditorId: user._id };

  /*
   * No Audit Plan visibility for operational/report roles.
   */
  return {
    _id: null,
  };
};


export const getAuditPlans = async (user) => {
  const jurisdiction =
    getAuditPlanReadJurisdiction(user);

  return await AuditPlan.find(jurisdiction)
    .collation({
      locale: "en",
      numericOrdering: true,
    })
    .sort({
      iqaNumber: 1,
    });
};


export const getAuditPlanById = async (
  id,
  user
) => {
  const jurisdiction =
    getAuditPlanReadJurisdiction(user);

  const plan = await AuditPlan.findOne({
    _id: id,
    ...jurisdiction,
  });

  if (!plan) {
    throw new AppError(
      "Audit Plan not found",
      404
    );
  }

  return plan;
};


/*
 * ============================================================
 * Planning management
 * ============================================================
 *
 * Only Admin/Super Admin may create/edit/delete planning data.
 *
 * Route authorization also enforces this, but service-level
 * enforcement prevents future route changes from accidentally
 * bypassing the workflow.
 */
const assertPlanningAdministrator = (user) => {
  if (!user) {
    throw new AppError(
      "Authentication required",
      401
    );
  }

  const role =
    normalizeUserValue(user.role);

  if (
    role !== "super_admin" &&
    role !== "admin"
  ) {
    throw new AppError(
      "You are not authorized to manage Audit Plans.",
      403
    );
  }
};


/*
 * ============================================================
 * Scheduling ownership
 * ============================================================
 *
 * Admin/Super Admin retain oversight.
 *
 * Audit Coordinator may schedule/unschedule only plans
 * explicitly assigned to their authenticated identity.
 */
const getSchedulableAuditPlan = async (
  id,
  user,
  allowLead = false,
  session
) => {
  if (!user) {
    throw new AppError(
      "Authentication required",
      401
    );
  }

  const role =
    normalizeUserValue(user.role);

  const name =
    normalizeUserValue(user.name);

  const filter = {
    _id: id,
  };

  if (
    role === "super_admin" ||
    role === "admin"
  ) {
    // Administrative oversight.
  } else if (
    role === "audit_coordinator"
  ) {
    if (!name) {
      throw new AppError(
        "Authenticated user has no valid identity.",
        403
      );
    }

    if (allowLead && user._id) filter.$or = [{ auditCoordinator: name }, { leadAuditorId: user._id }];
    else filter.auditCoordinator = name;
  } else if (allowLead && role === "auditor" && user._id) {
    filter.leadAuditorId = user._id;
  } else {
    throw new AppError(
      "You are not authorized to schedule this Audit Plan.",
      403
    );
  }

  const plan =
    await (session ? AuditPlan.findOne(filter).session(session) : AuditPlan.findOne(filter));

  if (!plan) {
    /*
     * Do not reveal whether another user's plan exists.
     */
    throw new AppError(
      "Audit Plan not found",
      404
    );
  }

  return plan;
};

/**
 * Resolve and validate Audit Plan organisational master data.
 *
 * Prakalpa Management is the source of truth for:
 * - Prakalpa
 * - Prakalpa Pramukh
 * - allowed Audit Areas
 *
 * Location Management is the source of truth for:
 * - Location
 * - Sublocations
 */
const resolvePlanningMasterData = async (data) => {
  const prakalpaName = String(data.prakalpa || "").trim();
  const locationName = String(data.location || "").trim();
  const sublocationName = String(data.sublocation || "").trim();

  if (!prakalpaName) {
    throw new AppError("Prakalpa is required.", 400);
  }

  const prakalpa = await Prakalpa.findOne({
    name: prakalpaName,
    active: true,
  });

  if (!prakalpa) {
    throw new AppError(
      "Selected Prakalpa does not exist or is inactive.",
      400
    );
  }

  const identity = resolvePrakalpaManager(prakalpa, await managerDirectory());
  if (identity.managerAssignmentStatus !== "resolved") {
    throw new AppError(`Prakalpa Manager assignment is ${identity.managerAssignmentStatus} for ${prakalpa.name}. Reconcile it in Prakalpa Management.`, 400);
  }
  const pramukh = identity.prakalpaPramukh;

  /*
   * Location is required only when this Prakalpa has
   * official active Location master records.
   *
   * Never create or infer a Location here.
   */
  const configuredLocations = await Location.find({
    prakalpa: prakalpa.name,
    active: true,
  });

  let location = null;
  let configuredSublocations = [];

  if (configuredLocations.length > 0) {
    if (!locationName) {
      throw new AppError(
        `Please select a Location for ${prakalpa.name}.`,
        400
      );
    }

    location = configuredLocations.find(
      (item) =>
        String(item.name || "").trim() === locationName
    );

    if (!location) {
      throw new AppError(
        `Location "${locationName}" does not belong to ${prakalpa.name} or is inactive.`,
        400
      );
    }

    configuredSublocations = (
      location.sublocations || []
    )
      .map((value) => String(value).trim())
      .filter(Boolean);

    if (
      sublocationName &&
      !configuredSublocations.includes(sublocationName)
    ) {
      throw new AppError(
        `Sublocation "${sublocationName}" does not belong to location "${location.name}".`,
        400
      );
    }
  } else {
    /*
     * No official Location records exist for this Prakalpa.
     * Do not manufacture one.
     *
     * Also reject a client trying to inject a Location that
     * is not present in master data.
     */
    if (locationName) {
      throw new AppError(
        `No Locations are configured for ${prakalpa.name}. Please configure official Location data before using a Location.`,
        400
      );
    }

    if (sublocationName) {
      throw new AppError(
        `A Sublocation cannot be selected because no Location is configured for ${prakalpa.name}.`,
        400
      );
    }
  }

  const configuredAuditAreas = (
    prakalpa.auditAreas || []
  )
    .map((value) => String(value).trim())
    .filter(Boolean);

  const requestedAuditAreas = Array.isArray(data.auditAreas)
    ? [
        ...new Set(
          data.auditAreas
            .map((value) => String(value).trim())
            .filter(Boolean)
        ),
      ]
    : [];

  if (requestedAuditAreas.length === 0) {
    throw new AppError(
      "Please select at least one Audit Area.",
      400
    );
  }

  const invalidAuditAreas = requestedAuditAreas.filter(
    (area) => !configuredAuditAreas.includes(area)
  );

  if (invalidAuditAreas.length > 0) {
    throw new AppError(
      `Invalid Audit Area selection for ${prakalpa.name}: ${invalidAuditAreas.join(", ")}`,
      400
    );
  }

  return {
    prakalpa: prakalpa.name,
    location: location ? location.name : "",
    sublocation: location ? sublocationName : "",
    prakalphaPramukh: pramukh,
    auditAreas: requestedAuditAreas,
  };
};


function planningPeriod(data, existing) {
  const hasYear = data.planningYear !== undefined;
  const hasQuarter = data.planningQuarter !== undefined;
  if (hasYear || hasQuarter) {
    const range = auditQuarterRange(data.planningYear, data.planningQuarter);
    if (!range) throw new AppError("Select a valid assessment year and planning quarter.", 400);
    return { auditPlannedDate: range.start };
  }
  if (existing?.planningQuarter) return { auditPlannedDate: existing.auditPlannedDate };
  return {};
}

export const createAuditPlan = async (
  data,
  user
) => {
  const planningAsCoordinator = user?.role === "audit_coordinator";
  if (!planningAsCoordinator) assertPlanningAdministrator(user);

  const masterData = await resolvePlanningMasterData(data);
  if (planningAsCoordinator) {
    if (user.additionalManager && managerAssignments(user).includes(masterData.prakalpa)) {
      throw new AppError("Another Audit Coordinator must plan audits for your assigned Prakalpa.", 403);
    }
    const allowedAreas = new Set((user.coordinatorAuditAreas ?? []).map(area => area.trim().toLowerCase()));
    if (!user.name?.trim() || !masterData.auditAreas.length || masterData.auditAreas.some(area => !allowedAreas.has(area.trim().toLowerCase()))) {
      throw new AppError("You can plan audits only for your assigned audit areas.", 403);
    }
  }

  const period = planningPeriod(data);
  const lead = data.leadAuditorId ? await resolveLeadAuditor({ id: data.leadAuditorId }) : null;
  const iqaNumber = await reserveAuditNumber(period.auditPlannedDate || data.auditPlannedDate);

  /*
   * Auditor assignment belongs to scheduling.
   *
   * Master-data-owned fields are also removed from
   * the request before persistence. Their validated
   * values come exclusively from master data.
   */
  const {
    auditors: _ignoredAuditors,
    status: _ignoredStatus,
    prakalpa: _ignoredPrakalpa,
    location: _ignoredLocation,
    sublocation: _ignoredSublocation,
    prakalphaPramukh: _ignoredPramukh,
    auditAreas: _ignoredAuditAreas,
    ...planningData
  } = data;

  const auditPlan = await AuditPlan.create({
    ...planningData,
    ...period,
    leadAuditorId: lead?._id,
    leadAuditor: lead?.name,
    ...masterData,
    ...(planningAsCoordinator ? { auditCoordinator: user.name.trim() } : {}),
    auditors: [],
    status: "pending",
    iqaNumber,
  });

  return await AuditPlan.findById(auditPlan._id);
};

export const updateAuditPlan = async (
  id,
  data,
  user
) => {
  const planningAsCoordinator = user?.role === "audit_coordinator";
  if (!planningAsCoordinator) assertPlanningAdministrator(user);

  const plan = planningAsCoordinator ? await AuditPlan.findOne({ _id: id, auditCoordinator: user.name }) : await AuditPlan.findById(id);

  if (!plan) {
    throw new AppError("Audit Plan not found", 404);
  }

  /*
   * Completed AuditPlans are historical records.
   */
  if (plan.status === "completed") {
    throw new AppError(
      "Completed audit plans cannot be edited.",
      400
    );
  }

  /*
   * Normal Audit Plan editing is allowed only while
   * the plan is pending/planned.
   *
   * Scheduled-audit changes are handled by
   * scheduledAuditService, which synchronizes the
   * master AuditPlan directly.
   */
  if (plan.status === "scheduled") {
    throw new AppError(
      "Scheduled audits must be edited from Scheduled Audits.",
      400
    );
  }

  /*
   * Build the complete planning state first.
   *
   * This is important for partial PUT/update requests:
   * unchanged values come from the existing plan while
   * submitted values override them.
   */
  const candidatePlanningData = {
    prakalpa:
      data.prakalpa !== undefined
        ? data.prakalpa
        : plan.prakalpa,

    location:
      data.location !== undefined
        ? data.location
        : plan.location,

    sublocation:
      data.sublocation !== undefined
        ? data.sublocation
        : plan.sublocation,

    auditAreas:
      data.auditAreas !== undefined
        ? data.auditAreas
        : plan.auditAreas,
  };

  const masterData =
    await resolvePlanningMasterData(
      candidatePlanningData
    );

  /*
   * Auditors do not belong to planning.
   *
   * Master-data-owned fields cannot be directly
   * overwritten by the client.
   */
  const {
    auditors: _ignoredAuditors,
    status: _ignoredStatus,
    prakalpa: _ignoredPrakalpa,
    location: _ignoredLocation,
    sublocation: _ignoredSublocation,
    prakalphaPramukh: _ignoredPramukh,
    auditAreas: _ignoredAuditAreas,
    ...planningData
  } = data;

  if (planningAsCoordinator) {
    const allowedAreas = new Set((user.coordinatorAuditAreas || []).map(area => area.trim().toLowerCase()));
    if (!user.name?.trim() || (user.additionalManager && managerAssignments(user).includes(masterData.prakalpa)) ||
        masterData.auditAreas.some(area => !allowedAreas.has(area.trim().toLowerCase()))) {
      throw new AppError("You can edit plans only within your assigned audit areas.", 403);
    }
    delete planningData.auditCoordinator;
  }
  if (data.leadAuditorId !== undefined) {
    const lead = data.leadAuditorId ? await resolveLeadAuditor({ id: data.leadAuditorId }) : null;
    plan.leadAuditorId = lead?._id;
    plan.leadAuditor = lead?.name;
  }
  delete planningData.leadAuditorId;
  delete planningData.leadAuditor;

  Object.assign(
    plan,
    planningData,
    planningPeriod(data, plan),
    masterData
  );

  /*
   * A plan edited from Audit Plan remains pending.
   */
  plan.status = "pending";
  plan.auditors = [];

  await plan.save();

  return await AuditPlan.findById(plan._id);
};

export const deleteAuditPlan = async (
  id,
  user
) => {
  assertPlanningAdministrator(user);

  const plan = await AuditPlan.findById(id);

  if (!plan) {
    throw new AppError("Audit Plan not found", 404);
  }

  if (plan.status === "scheduled") {
    throw new AppError(
      "A scheduled audit cannot be deleted from the audit lifecycle.",
      400
    );
  }

  if (plan.status === "completed") {
    throw new AppError(
      "A completed audit cannot be deleted from the audit lifecycle.",
      400
    );
  }

  if (await ScheduledAudit.exists({ auditPlan: plan._id })) throw new AppError('A linked Scheduled Audit must be reviewed before deleting its plan.', 409);

  await plan.deleteOne();

  return;
};

export const scheduleAuditPlan = async (
  id,
  scheduleData,
  user
) => mongoose.connection.transaction(async session => {
  const plan =
    await getSchedulableAuditPlan(
      id,
      user,
      true,
      session
    );

  if (plan.status === "completed") {
    throw new AppError(
      "Completed audits cannot be scheduled.",
      400
    );
  }

  if (plan.status === "scheduled") {
    throw new AppError(
      "This audit is already scheduled.",
      400
    );
  }

  if (plan.leadAuditorId && scheduleData.leadAuditorId &&
      String(plan.leadAuditorId) !== String(scheduleData.leadAuditorId)) {
    throw new AppError("Change the Lead Auditor in Audit Plan before scheduling.", 409);
  }
  const lead = await resolveLeadAuditor({ id: plan.leadAuditorId || scheduleData.leadAuditorId, name: scheduleData.leadAuditor });
  const team = await resolveAuditTeam({ ...scheduleData, lead, auditAreas: plan.auditAreas });

  /*
   * The scheduled start date becomes the current
   * operational audit date on the master AuditPlan.
   */
  if (plan.planningQuarter && (!scheduleData.startDate || !scheduleData.endDate)) {
    throw new AppError("Enter the audit start and end dates when scheduling.", 400);
  }
  const requestedStartDate =
    scheduleData.startDate ||
    scheduleData.auditPlannedDate ||
    plan.auditPlannedDate;

  const requestedEndDate =
    scheduleData.endDate ||
    requestedStartDate;

  const startDate =
    new Date(requestedStartDate);

  const endDate =
    new Date(requestedEndDate);

  if (Number.isNaN(startDate.getTime())) {
    throw new AppError(
      "Invalid Start Date.",
      400
    );
  }

  if (Number.isNaN(endDate.getTime())) {
    throw new AppError(
      "Invalid End Date.",
      400
    );
  }

  if (endDate < startDate) {
    throw new AppError(
      "End Date cannot be before Start Date.",
      400
    );
  }

  if (await ScheduledAudit.exists({ auditPlan: plan._id }).session(session)) throw new AppError('A Scheduled Audit already exists; its history cannot be replaced.', 409);
  if (!plan.planningQuarter) plan.auditPlannedDate = startDate;
  plan.status = "scheduled";
  plan.auditors = team.auditors;
  plan.leadAuditorId = lead._id;
  plan.leadAuditor = lead.name;

  await plan.save({ session });

  const scheduledAuditData = {
    auditPlan: plan._id,
    iqaNumber: plan.iqaNumber,
    prakalpa: plan.prakalpa,
    location: plan.location,
    sublocation: plan.sublocation,
    auditCoordinator: plan.auditCoordinator,
    prakalphaPramukh: plan.prakalphaPramukh,
    auditAreas: plan.auditAreas,
    purpose: plan.purpose || "",
    ...team,
    leadAuditorId: lead._id,
    leadAuditor: lead.name,
    workflowMode: "legacy",
    startDate,
    endDate,
    status: "upcoming",
    mailSent: false,
  };

  await new ScheduledAudit(scheduledAuditData).save({ session });
  return plan;
});

/*
 * Move scheduled → pending/planned.
 *
 * Scheduling-only information is removed by deleting
 * the linked ScheduledAudit.
 *
 * Coordinator remains on AuditPlan because it is a
 * planning-phase value.
 *
 * Auditors are cleared because they belong to the
 * scheduling phase.
 */
export const unscheduleAuditPlan = async (
  id,
  user
) => {
  const plan =
    await getSchedulableAuditPlan(
      id,
      user
    );

  if (plan.status === "completed") {
    throw new AppError(
      "Completed audits cannot be unscheduled.",
      400
    );
  }

  if (plan.status !== "scheduled") {
    throw new AppError(
      "Only scheduled audit plans can be unscheduled.",
      400
    );
  }

  const scheduled = await ScheduledAudit.findOne({ auditPlan: plan._id });
  if (!scheduled) throw new AppError('Linked Scheduled Audit not found.', 409);
  await withAuditWrite(scheduled._id, async (audit, session) => {
    if (user.role === 'audit_coordinator' && audit.auditCoordinator !== user.name) throw new AppError('This audit is outside your assignment.', 403);
    await assertAuditHistoryCanBeRemoved(audit, session);
    await ScheduledAudit.deleteOne({ _id: audit._id }, { session });
    plan.status = 'pending';
    plan.auditors = [];
    await plan.save({ session });
  });

  return plan;
};
