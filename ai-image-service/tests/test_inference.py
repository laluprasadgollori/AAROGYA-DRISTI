from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_demo_provider_is_explicitly_nonclinical_and_never_claims_a_finding():
    response = client.post("/infer", json={"image_reference": "507f1f77bcf86cd799439011"})

    assert response.status_code == 200
    result = response.json()
    assert result["state"] == "insufficient_image"
    assert result["notForClinicalUse"] is True
    assert result["modelName"] == "illustrative-demo-placeholder"
    assert result["overlay"] is None
    assert "not trained or validated" in result["limitations"]


def test_invalid_image_references_are_rejected():
    response = client.post("/infer", json={"image_reference": "../../patient-photo.jpg"})

    assert response.status_code == 422
