from fastapi import FastAPI
from pydantic import BaseModel, Field
from typing import Literal
import os

app = FastAPI(title="AgentSphere AI Gateway", version="1.0.0")
class GenerateRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=20000)
    provider: Literal["mock", "ollama"] = "mock"
    model: str = "agentsphere-mock-v1"
    max_tokens: int = Field(default=256, ge=1, le=2048)
class GenerateResponse(BaseModel):
    text: str
    provider: str
    model: str
    input_tokens: int
    output_tokens: int
    simulated: bool
@app.get("/healthz")
def health(): return {"status":"ok", "provider":os.getenv("LLM_DEFAULT_PROVIDER", "mock")}
@app.post("/v1/generate", response_model=GenerateResponse)
def generate(req: GenerateRequest):
    if req.provider == "ollama":
        from urllib.request import Request, urlopen
        import json
        body=json.dumps({"model":req.model,"prompt":req.prompt,"stream":False,"options":{"num_predict":req.max_tokens}}).encode()
        request=Request(os.getenv("OLLAMA_BASE_URL","http://localhost:11434")+"/api/generate",data=body,headers={"Content-Type":"application/json"})
        with urlopen(request, timeout=60) as response: result=json.loads(response.read())
        return GenerateResponse(text=result.get("response",""),provider="ollama",model=req.model,input_tokens=int(result.get("prompt_eval_count",0)),output_tokens=int(result.get("eval_count",0)),simulated=False)
    return GenerateResponse(text="Deterministic demo response: "+req.prompt[:300],provider="mock",model=req.model,input_tokens=len(req.prompt.split()),output_tokens=12,simulated=True)
