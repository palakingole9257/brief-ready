# BriefReady backend
    pip install -r requirements.txt
    cp .env.example .env   # add ANTHROPIC_API_KEY
    uvicorn app.main:app --reload     # docs at /docs
    pytest                            # no API key needed (LLM is faked)
Render start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
