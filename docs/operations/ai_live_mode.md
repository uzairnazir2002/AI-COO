# The AI assistant

## How an answer is made

1. The AI gets the question, the date, the currency and a list of lookups. It never gets the business name or an email.
2. It asks for lookups (`ai_lookups.py`). The app runs them, read only, inside one business, with the person's own rights.
3. It writes the answer. The app checks every figure against the looked-up data (`ai_number_check.py`). A figure that is
   not there is sent back once, and if it stays it is shown as not found in the data.
4. Changes are only suggested (`ai_action_service.py`). A budget, alert or forecast changes when an owner or editor
   presses Approve, with the same checks and audit log as on the normal page.
5. If the first AI service is busy, the next one in `AI_PROVIDER` starts afresh. If none can answer, the app answers in
   plain sentences from the same lookups and marks the answer "Not written by AI".

## Limits

| Setting | Meaning |
|---|---|
| `AI_DAILY_QUESTIONS_PER_USER` | Questions per person per day (UTC). Then asking is refused until tomorrow. |
| `AI_DAILY_QUESTIONS_TOTAL` | AI answers and dashboard summaries per day for the whole app. Then answers are plain sentences. |
| Plan limit `ai_summaries` | AI uses per business per month. |

One question can take up to 5 calls to the AI service, so set the daily total well below the service's own limit.

## Before going live

- The free Gemini version may not serve visitors from the EEA, Switzerland or the UK. Set `AI_COUNTRY_HEADER` to the
  header your host fills in, so those visitors get Groq. Visitors without a known country do too.
- On the free Gemini version Google may use what is sent to improve its products. The chat page says so. Use it with demo
  data only, and a paid key for real businesses.

## 1) Set env values

### Gemini with Groq as backup

```env
AI_PROVIDER=gemini,groq
AI_GEMINI_API_KEY=<key from https://aistudio.google.com/apikey>
AI_GROQ_API_KEY=<key from https://console.groq.com/keys>
```

### A model on your own machine

```env
AI_PROVIDER=local
AI_LOCAL_BASE_URL=http://localhost:11434/v1
AI_LOCAL_MODEL=qwen3.5:4b
AI_TIMEOUT_SECONDS=45
```

### OpenAI

```env
AI_PROVIDER=openai
AI_OPENAI_API_KEY=<your-api-key>
AI_OPENAI_MODEL=gpt-4o-mini
AI_OPENAI_BASE_URL=https://api.openai.com/v1
AI_TIMEOUT_SECONDS=20
```

### Office Ollama server (shared API, dashboard summary only)

```env
AI_PROVIDER=ollama_server
AI_OLLAMA_SERVER_URL=http://<server-ip>:5000/ai
AI_OLLAMA_SERVER_API_KEY=<shared-secret-key>
AI_OLLAMA_SERVER_MODEL=gemma3:1b
AI_TIMEOUT_SECONDS=20
```

Restart backend after env changes.

## 2) Verify provider health

```bash
curl "http://localhost:8000/api/v1/ai/health?org_id=<ORG_ID>&live_check=true" \
  -H "Authorization: Bearer <ACCESS_TOKEN>"
```

Expected:
- `provider.provider` equals `AI_PROVIDER`
- `provider.configured = true`
- `provider.healthy = true`
- `provider.live_check_performed = true`
- `fallback_ready = true`

Automated verification:

```bash
python scripts/ops/verify_ai_live_mode.py \
  --api-base-url http://localhost:8000/api/v1 \
  --database-url postgresql://ai_coo:ai_coo@localhost:5432/ai_coo \
  --live-check \
  --verify-fallback-test \
  --fallback-test-path backend/app/tests/test_ai_service.py::test_ai_service_falls_back_on_provider_error
```

## 3) Verify grounded summary + fallback behavior

Run backend AI tests:

```bash
cd backend
..\.venv\Scripts\python.exe -m pytest app/tests/test_ai_service.py app/tests/test_ai_assistant.py app/tests/test_ai_chat_endpoint.py -q
```

This validates:
- answers come from looked-up data, and invented figures are corrected or flagged
- a failing service is replaced by the next one, then by plain answers
- nothing changes without approval, and limits hold
- AI health endpoint reports provider/fallback readiness
