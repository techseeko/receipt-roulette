---
name: Receipt photo privacy
description: Receipt images should be processed on-device, not sent to a cloud OCR service.
---

Process receipt photos entirely in the browser and do not upload or persist them.

**Why:** The user chose on-device OCR to keep receipt images out of external services.

**How to apply:** Keep future receipt-scanning changes client-side; downloading OCR code or language data is separate from sending receipt images.
