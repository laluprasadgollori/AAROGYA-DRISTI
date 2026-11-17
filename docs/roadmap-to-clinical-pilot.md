# Roadmap: demonstration to an approved clinical pilot

This roadmap is a gate list, not authorization or a claim of regulatory compliance.

1. **Governance and intended use** — name accountable clinical, privacy, security, and operations owners; define intended users/population, clinical scope, contraindications, escalation paths, and exclusions. Obtain health-authority authorization, ethics review, and approved clinical protocols before collecting real data.
2. **Regulatory and legal review** — obtain qualified Indian regulatory advice for the intended software/model; determine applicable approvals and registration; assess DPDP obligations, notices, lawful basis, data-principal rights, processor contracts, breach response, residency, retention, and audit evidence.
3. **Security and privacy engineering** — independent threat model and penetration test; KMS/HSM-backed field-level encryption; production identity/MFA; managed encrypted storage with signed access; secret rotation; abuse detection; secure SDLC, SBOM, vulnerability remediation, and incident-response exercise.
4. **Infrastructure and operations** — select approved cloud and region; provision managed database, object store, key management, network controls, HTTPS, WAF, monitoring, alerting, uptime checks, scheduled encrypted backups, restore drills, and approved RPO/RTO.
5. **Clinical workflow validation** — clinician-led usability and safety review in Telugu/English; verify translations; define human oversight and documentation; test emergency handling, access boundaries, consent withdrawal, correction/erasure, and downtime procedures.
6. **Model approval and validation** — procure or train a lawfully sourced model; document provenance and intended use; independently validate using an approved representative dataset; assess subgroup performance, false negatives/positives, calibration, drift and human factors; obtain applicable clinical/regulatory/ethics authorization. The current placeholder is not a candidate model.
7. **Controlled pilot** — only after gates 1–6, start a limited, monitored pilot under an approved protocol, with clinician accountability, patient notices/consent, safety monitoring, rollback/stop criteria, audit review, and a documented evaluation.

NP-NCD alignment and any program integration require confirmation by responsible health authorities and clinical program owners. No such alignment or approval is asserted by this simulation.
