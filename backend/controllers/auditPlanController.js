import { notificationFeedback } from "../services/auditNotificationQueue.js";
import AuditPlan from "../models/AuditPlan.js";
import ScheduledAudit from "../models/ScheduledAudit.js";
import { planChanged, scheduleChanged } from "../services/auditNotifications.js";

import { validationResult } from "express-validator";

import asyncHandler from "../middleware/asyncHandler.js";
import ApiResponse from "../utils/ApiResponse.js";
import AppError from "../utils/AppError.js";

import * as auditPlanService from "../services/auditPlanService.js";

export const getAuditPlans = asyncHandler(async (req, res) => {

  const plans = await auditPlanService.getAuditPlans(
    req.user
  );

  res.json(
    new ApiResponse(
      200,
      "Audit plans fetched successfully",
      plans
    )
  );

});

export const getAuditPlanById = asyncHandler(async (req, res) => {

  const plan = await auditPlanService.getAuditPlanById(
    req.params.id,
    req.user
  );

  res.json(
    new ApiResponse(
      200,
      "Audit plan fetched successfully",
      plan
    )
  );

});

export const createAuditPlan = asyncHandler(async (req, res) => {

  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    throw new AppError(errors.array()[0].msg, 400);
  }

  const plan = await auditPlanService.createAuditPlan(
    req.body,
    req.user
  );

  await notificationFeedback(res, settings => planChanged(plan, null, settings));
  res.status(201).json(
    new ApiResponse(
      201,
      "Audit plan created successfully",
      plan
    )
  );

});

export const updateAuditPlan = asyncHandler(async (req, res) => {

  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    throw new AppError(errors.array()[0].msg, 400);
  }

  const previous = await AuditPlan.findById(req.params.id).lean().catch(() => null);
  const plan = await auditPlanService.updateAuditPlan(
    req.params.id,
    req.body,
    req.user
  );

  await notificationFeedback(res, settings => planChanged(plan, previous, settings));
  res.json(
    new ApiResponse(
      200,
      "Audit plan updated successfully",
      plan
    )
  );

});

export const deleteAuditPlan = asyncHandler(async (req, res) => {

  await auditPlanService.deleteAuditPlan(
    req.params.id,
    req.user
  );

  res.json(
    new ApiResponse(
      200,
      "Audit plan deleted successfully"
    )
  );

});

export const scheduleAuditPlan = asyncHandler(async (req, res) => {

  const plan = await auditPlanService.scheduleAuditPlan(
    req.params.id,
    req.body,
    req.user
  );

  await notificationFeedback(res, async settings => scheduleChanged("scheduled",
      await ScheduledAudit.findOne({ auditPlan: plan._id }).lean(), null, settings));
    res.json(
    new ApiResponse(
      200,
      "Audit scheduled successfully",
      plan
    )
  );

});


export const unscheduleAuditPlan =
  asyncHandler(async (req, res) => {
    const previous = await ScheduledAudit.findOne({ auditPlan: req.params.id }).lean().catch(() => null);
    const plan =
      await auditPlanService.unscheduleAuditPlan(
        req.params.id,
        req.user
      );

    await notificationFeedback(res, settings => scheduleChanged("cancelled", previous, null, settings));
    res.json(
      new ApiResponse(
        200,
        "Audit plan unscheduled successfully",
        plan
      )
    );
  });
