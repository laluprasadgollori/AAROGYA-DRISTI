from __future__ import annotations

from typing import Literal, Protocol

from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field


class InferenceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    image_reference: str = Field(pattern=r"^[a-fA-F0-9]{24}$")


class InferenceResponse(BaseModel):
    state: Literal[
        "insufficient_image",
        "suspicious_for_review",
        "no_suspicious_finding",
    ]
    confidence: float | None = None
    overlay: dict | None = None
    modelName: str
    modelVersion: str
    notForClinicalUse: Literal[True] = True
    limitations: str


class ModelProvider(Protocol):
    async def infer(self, image_reference: str) -> InferenceResponse: ...


class IllustrativeDemoProvider:
    """No trained model is shipped; the only honest output is insufficient_image."""

    async def infer(self, image_reference: str) -> InferenceResponse:
        del image_reference
        return InferenceResponse(
            state="insufficient_image",
            modelName="illustrative-demo-placeholder",
            modelVersion="0.1.0",
            notForClinicalUse=True,
            overlay=None,
            limitations=(
                "Illustrative demonstration placeholder only. It does not inspect image pixels, "
                "is not trained or validated for cancer detection, and must not guide clinical care."
            ),
        )


def create_app(provider: ModelProvider | None = None) -> FastAPI:
    model_provider = provider or IllustrativeDemoProvider()
    app = FastAPI(
        title="Aarogya Drishti Illustrative Image Assessment",
        version="0.1.0",
        docs_url=None,
        redoc_url=None,
    )

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok", "model": "illustrative-demo-placeholder"}

    @app.post("/infer", response_model=InferenceResponse)
    async def infer(request: InferenceRequest) -> InferenceResponse:
        return await model_provider.infer(request.image_reference)

    return app


app = create_app()
