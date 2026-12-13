export const checklistRoles = ["audit_coordinator", "auditor", "admin"] as const;

const departments = [
  "Blood Center", "Finance & Accounts", "HR", "IT", "JBVM Chitradurga",
  "JGRV-Kalyan Nagar", "JGRVK", "Madhava Srushti", "Madhyama", "Mudranalaya",
  "PARVS RVM", "Prashikshana Bharati", "Quality & Systems", "Repair & Maintenance",
  "Resource Mobilization", "RP State Board Kriya Samiti", "RPUC", "RV-DVG", "RV-DWD",
  "RV-Holehonnur", "RV Kannada High School HBH", "RVK-A", "RVK-Ballari", "RVK-BSK",
  "RVK-DVG", "RVK-DWD", "RVK-HBH", "RVK-Kalaburagi", "RVK-Kerur",
  "RVK-Mangaluru", "RVK-Mysore-Srinagar", "RVK-Mysore-Vijaynagar", "RVK-Sattur",
  "RVK-Somanahalli", "Sahitya", "Samvit", "Seva Vasati", "SSVB Srirampura",
  "SVM HBH", "Tapas Saadhana", "Transport", "Yoga Kendra",
];

export const sharedChecklistAreas = [
  { label: "Repairs & Maintenance", department: "Repair & Maintenance" },
  { label: "IT", department: "IT" },
  { label: "Human Resource", department: "HR" },
  { label: "Transport", department: "Transport" },
];

const sharedDepartments = new Set(sharedChecklistAreas.map(area => area.department));
export const mugiluPrakalpas = departments.filter(department => !sharedDepartments.has(department));
const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const prakalpaAliases: Readonly<Record<string, string>> = {
  rvdharwad: "RV-DWD",
  rvdavanagere: "RV-DVG",
  rvkdharwad: "RVK-DWD",
  rvkdavanagere: "RVK-DVG",
  rvkkalaburgi: "RVK-Kalaburagi",
  rvkmysorevijayanagar: "RVK-Mysore-Vijaynagar",
  madhavsrushti: "Madhava Srushti",
};
const areaDepartments: Readonly<Record<string, string>> = {
  repairsmaintenance: "Repair & Maintenance",
  repairmaintenance: "Repair & Maintenance",
  facilitymaintenance: "Repair & Maintenance",
  it: "IT",
  informationtechnology: "IT",
  hr: "HR",
  humanresource: "HR",
  humanresources: "HR",
  transport: "Transport",
  transportation: "Transport",
};

export function mugiluPrakalpa(prakalpa: string) {
  const normalized = key(prakalpa);
  return mugiluPrakalpas.find(dept => key(dept) === normalized) || prakalpaAliases[normalized];
}

export function mugiluChecklistUrl(department = "") {
  const params = new URLSearchParams({
    sort: "uploaded_at", dir: "desc", q: "", dept: department, type: "Checklist", cat: "",
  });
  return `https://mugilu.rashtrotthana.org/login?${params}`;
}

export function auditChecklistPath(audit: { iqaNumber: string; prakalpa: string; auditAreas?: string[] }) {
  const params = new URLSearchParams({ audit: audit.iqaNumber, prakalpa: audit.prakalpa });
  audit.auditAreas?.forEach(area => params.append("area", area));
  return `/checklist?${params}`;
}

export function auditChecklistDepartment(area: string, prakalpa: string) {
  const normalized = key(area);
  if (["sopscompliance", "sopcompliance", "sqaa", "sops", "sop"].includes(normalized)) {
    return mugiluPrakalpa(prakalpa);
  }
  return areaDepartments[normalized];
}
