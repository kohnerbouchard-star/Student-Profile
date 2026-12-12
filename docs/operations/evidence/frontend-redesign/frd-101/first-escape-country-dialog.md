# FRD-101/102 Dashboard country dialog first Escape

Dashboard made the background inert when opening country intelligence, then deferred focus across two animation frames. In the saved original WebKit failure, Close ultimately gained focus. A controlled repeat on immutable `d80897e15d0d4960bb6d85380de9eb318e39473d` held scheduled animation frames until after the first actual keyboard Escape. In both WebKit and Chromium, Enter opened the exact country and the first Escape reached the document body while the shell was inert. The dialog stayed open. A subsequent Escape worked after Close received focus. [Original WebKit regression and Arrival](../frd-301/required-first-session-arrival.md).

The existing Country dialog now takes focus during the render that opened it. The close button owns the first Escape and the existing country focus controller restores the identical map region without changing the selected route. The current dialog focus no longer waits for the shell’s later frame. The World country view still uses the captured focused control and scroll position when refreshing its detail. [Terminal dialog lifecycle](../../../../../player-terminal/src/app.js#L128) · [Country map focus return](../../../../../player-terminal/src/accessibility/country-focus-controller.js#L20).

On `d8de561bdf31f67631f6026899a2a4ef3a7b2b08`, tree `4ecb5743de1f36a5b7e35fcc7409f08c796d0a93`, both browser engines opened the dialog with Enter, held deferred frames, recorded Close as the first Escape target and dismissed immediately. Both restored the map region and repeated normal pointer open and keyboard close. Chromium used the 320 × 568 touch viewport. WebKit used 1024 × 540. The main Dashboard browser checks, the first-Escape regression and the keyboard map smoke passed all eight cases. The exact captures showed the Close control visible at both dimensions. Protected classroom browser qualification remains open.

| Artifact relative to `work/` | SHA-256 |
| --- | --- |
| `frd101-country-focus/baseline.WdsJ43/git-source.txt` | `25b0192860f316a4980ff052ce8f31aa436398dece696588cf2e04f317bbc0ab` |
| `frd101-country-focus/baseline.WdsJ43/proof.log` | `a1f9c565acfaf0bd2940ffb66f76e77e677a5b0e7da188d02248d76e2f6d0720` |
| `frd101-country-focus/baseline.WdsJ43/webkit-focus.json` | `35c1ad7ecc34898c721b1555ff78d13192deef2e2ea0bb3ad4ac03d366be310c` |
| `frd101-country-focus/baseline.WdsJ43/chromium-focus.json` | `69a7903908756fb6b7ec8ff72d5e61011b426428502abf9c070540894fc03da3` |
| `frd101-country-focus/fixed.zttOD3/git-source.txt` | `e8732833385d7913a2ef4314d1ca21fab120a2e223851da43b5fc6b85291e169` |
| `frd101-country-focus/fixed.zttOD3/proof.log` | `c858b1f5d6e3e93be28c1384d95d53b2fb94af66c8e3a55eec9acb46e1a8b78a` |
| `frd101-country-focus/fixed.zttOD3/webkit-focus.json` | `21c619d2e5df2a4e7fcc91bb3e3f68603728fa73249cb6790f35bed79aa2781f` |
| `frd101-country-focus/fixed.zttOD3/chromium-focus.json` | `b9b1d1cd0a9f65971f30b221a2b9a6d374692a74edbf36cea062da67f1a6f131` |
| `frd101-country-focus/fixed.zttOD3/webkit-dashboard-country.png` | `24569f6f10f4433d9d95a3ef4595b9fad4d1cc33919b6ce2a70c7b873d100e1d` |
| `frd101-country-focus/fixed.zttOD3/chromium-dashboard-country.png` | `24578fd549ba0a1f0e8458b693838cba339047c40965d2b6745cfeb603798268` |
| `frd101-country-focus/regression.log` | `ec7005b8a6aecdb0af4920d8b8eafa96f4f129d11d3a1492143102e663adf21a` |
