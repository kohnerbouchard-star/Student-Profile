# FRD-203 Class date, posted credit and connected Attendance correction

On a UTC-configured class at the Dec 12 UTC and Dec 13 Seoul boundary, the baseline installed Staff roster showed Dec 13 while the Player read reported Dec 12. The current-day Staff read now uses the existing configured Attendance timezone and date owner. The historical date stays explicit. Staff reward history follows the actual linked class Attendance credit, so the accounting offset and an unrelated Seoul posting-time cutoff cannot replace or hide the Player reward. Player Profile labels the stored time **Attendance recorded at** for both scans and manual corrections. [Staff current-day read](../../../../../backend/supabase/functions/admin-api/readExtensions.ts) · [Scoped credit read](../../../../../backend/supabase/functions/admin-api/attendanceReadModels.ts) · [Player presentation](../../../../../player-terminal/src/pages/profile-page.js).

Commit `eca2e2835ab5c6d523e564e70865dae25570e10e` passed the connected correction in Chromium at 320 × 568 and WebKit at 1024 × 540. The installed Staff picker kept the selected Player's reason and focus through an actual held roster GET, then sent one scoped correction. A real stored Player session in the UTC class saw the same Late timestamp or Excused status with no timestamp. Private Staff reasons stayed private and the correction left Checking unchanged. The same-name foreign target was denied by the actual write owner, and both roles saw Dec 13 for the separate Seoul class.

A genuine clock-in in the UTC class posted one 12.34 ECO Checking increase and one matching Staff reward credit. SQL verified three Attendance rows, two manual audit entries, one reward credit, one accounting offset and zero foreign writes. The exact fixture used PostgreSQL 17.6, PostgREST 14.14 and the existing production owners with synthetic session bootstrap and rate admission. The exact focused backend cut passed 20 checks, Player verification passed, and the installed Player Profile spec passed both profiles. Protected classroom authentication, affected deployed reads and the physical scanner remain open.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd203-correction-native/owned-source.git-blobs` | `a9b623f1979979c33e5aa5d9cf5af9a5808669021636f6d3e9fa15016e451538` |
| `frd203-correction-native/final3/result.json` | `3d41c60e2e0d3291a4e8765f51811202434ad377d2581e251f2d4ecc573538db` |
| `frd203-correction-native/run.bRXa9N/production-blobs.txt` | `97e037d956e6659a88ab6dedc135870fddbe72d7ea37035d2e9fab7199018413` |
| `frd203-correction-native/run.bRXa9N/sql-facts.txt` | `e02143c4e4bfbf4882cb311561e61cc1fbf5c1967c39b8929ab9ebc1d36ac3a7` |
