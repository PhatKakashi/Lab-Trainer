# Lab Receiving & Processing Trainer (Policy + Drills)

This build adds a **Policy Importer**, **Drill modes**, and **Skill analytics** to help you train exactly where it counts.

- **Policy Importer** (Privacy‑safe): Load a local `policies.json` at runtime so your facility rules apply without publishing them. The file never leaves your browser.
- **Drill Modes:** target Consolidation, Rejection triage, CSF/body fluids, Coag (blue tops), or Micro (culture/Gram). Cases are biased to surface those patterns.
- **Skill Analytics:** per‑skill accuracy for Verify, Reject, Consolidate, Add‑on, Routing + badges and timing bonuses.
- **Teaching Layer:** principles/“why ordered” + quick quiz for orders; toggle Teach mode on/off.

## Host on GitHub Pages
1. Create a new repo and upload these files: `index.html`, `style.css`, `app.js`, `tests.json`, `policy_template.json`, `README.md`.
2. In GitHub: **Settings → Pages → Build and deployment** → Source: **Deploy from a branch** (root). Save.
3. Open your Pages URL after the build finishes (usually ~1–2 min).

## Use the Policy Importer
- Go to the **Policy** tab → **Download template** → edit locally (not in the repo) → **Load Policy JSON**.
- The merged policy is shown as “Active Policy (merged)” and stored in your browser until you clear it.

### Policy schema (short)
```json
{
  "timeTargetsSec": { "ROUTINE": 180, "ASAP": 120, "STAT": 60 },
  "consolidate": { "merge": ["CHEM","HEME","SERO","UA"], "keep": ["COAG","MICRO","VIRO","BBK"] },
  "addOnWindowsHours": { "CHEM": 8, "HEME": 24, "COAG": 4, "UA": 0, "MICRO": 0, "VIRO": 0 },
  "csf": { "tubeConvention": "1—Chem/Immuno, 2—Heme, 3—Micro, 4—Special", "plateTube": 3 },
  "containers": { "BLU": { "rejectIf": ["underfill","clot"], "notes": "9:1 fill; keep with Coag" } },
  "rejectRules": [
    { "whenAnyFlag": ["ID mismatch","Leaking"], "action": "reject" },
    { "whenAll": ["container=BLU","flag=Blue not full"], "action": "reject" }
  ]
}
```

## Customize & Extend
- Add tests/containers or tweak teaching text in `tests.json`.
- Adjust drill behavior in `genCase()` inside `app.js`.
- Export your progress with **Export stats** (JSON).

> Educational use only. Always follow your lab’s SOPs and Cerner workflows. No PHI — cases are generated in your browser.
