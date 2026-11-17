# AI provenance and limitations

## Oral-image assessment

The repository's FastAPI service uses `IllustrativeDemoProvider` from `ai-image-service/app/main.py`. Its model label is `illustrative-demo-placeholder`, version `0.1.0`. It does not retrieve or inspect image pixels and always returns `insufficient_image`; it has no weights, training dataset, localization capability, or cancer-detection validation. Outputs set `notForClinicalUse: true`, include no overlay, and describe these limits.

This is a protocol demonstration, not an AI model and not evidence of diagnostic performance. No sensitivity, specificity, calibration, or clinical validation claim is supported.

## AI Doctor and optional providers

AI Doctor is a separate advisory conversation feature. Optional provider/model identifiers and credentials are configured by the operator. Patient-entered prompts may be sent to that configured provider; the repository does not establish a provider contract, retention behavior, data residency, or clinical approval. The optional model must not confirm or stage cancer, provide a definitive diagnosis, prescribe, or tell a patient they are cancer-free. Emergency messaging prioritizes India's 112 number. Any reported output is advisory and separate from a clinician's signed conclusion.

Optional speech, maps, and video services also depend on operator configuration. Browser speech-recognition implementations may process audio outside the application. Users are warned in the UI and can type instead.

## Integration diagram

```mermaid
flowchart LR
  Client[React client] --> API[Express API]
  API -->|image reference only| Demo[FastAPI illustrative provider]
  Demo -->|insufficient_image, notForClinicalUse| API
  API --> Store[(Immutable AI output history)]
  Clinician[Authorized clinician] -->|separate signed review| Review[(Clinical review history)]
```

## Replacement and validation requirements

Replacing the placeholder requires an approved model/provider, provenance and license review, intended-use definition, representative and lawfully sourced validation data, an independent clinical validation protocol, subgroup and Telugu-language evaluation where applicable, calibration and failure analysis, version control, monitoring, human-factors review, regulatory/ethics authorization, and an independent security/privacy assessment. Until all are approved, the placeholder and all model outputs remain explicitly non-clinical.
