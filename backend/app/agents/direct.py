"""Strands direct tools have no ambient network model. The opt-in provider owns inference."""

from strands.models.model import Model


class DirectOnly(Model):
    def get_config(self):
        return {"model_id": "deterministic-tools"}

    def update_config(self, **kwargs):
        raise PermissionError("Direct tools have immutable configuration")

    async def stream(self, *args, **kwargs):
        raise PermissionError(
            "Use the consent-gated transcription understanding provider"
        )

    structured_output = stream
