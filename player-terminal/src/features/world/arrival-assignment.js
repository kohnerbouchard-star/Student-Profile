export function confirmedArrivalAssignment(arrival) {
  const assignment = arrival?.assignment;
  const publicKey = (value) => typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(value);
  if (arrival?.required !== false || arrival.questionnaire !== null || !assignment ||
      !publicKey(assignment.classId) || !publicKey(assignment.countryId) ||
      !["questionnaire", "admin_override"].includes(assignment.source) ||
      !Number.isSafeInteger(assignment.revision) || assignment.revision < 0) return null;
  return assignment;
}
