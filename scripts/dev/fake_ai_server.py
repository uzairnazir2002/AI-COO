"""A stand-in for an AI service, to try the chat page without a key, a download or the internet.

    python scripts/dev/fake_ai_server.py            (listens on 127.0.0.1:18099)
    AI_PROVIDER=local AI_LOCAL_BASE_URL=http://127.0.0.1:18099/v1

It looks things up like a real model would, but its choices are fixed by a few words in the question:
"budget for" suggests a budget, "invent" makes up a figure, "fail" breaks, anything else reads the key numbers.
"""
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def reply_to(messages: list[dict]) -> dict:
    start = max(i for i, m in enumerate(messages) if m["role"] == "user" and "not in the data" not in m["content"])
    question = messages[start]["content"].lower()
    results = [json.loads(m["content"]) for m in messages[start:] if m["role"] == "tool"]
    if "fail" in question:
        raise RuntimeError("asked to fail")
    if "invent" in question:
        return {"role": "assistant", "content": "You will earn 987,654 next year."}
    if not results:
        name, arguments = "get_key_numbers", {}
        if "budget for" in question:
            today = messages[0]["content"].split("Today is ")[1][:10]
            name, arguments = "suggest_budget", {
                "category": question.split("budget for ")[1].strip(" ?.").title(),
                "month": today[:8] + "01", "amount": 1200, "reason": "A limit makes overspending visible early.",
            }
        call = {"id": "call_1", "type": "function", "function": {"name": name, "arguments": json.dumps(arguments)}}
        return {"role": "assistant", "content": None, "tool_calls": [call]}
    data = results[-1]
    if "cash_today" in data:
        return {"role": "assistant", "content": f"You have {data['cash_today']} in cash today. Expenses were {data['expenses']}."}
    return {"role": "assistant", "content": "I suggest this budget. It waits for your approval." if "error" not in data else data["error"]}


class Handler(BaseHTTPRequestHandler):
    def _send(self, status: int, body: dict) -> None:
        raw = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        self._send(200, {"data": [{"id": "fake"}]})

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        try:
            self._send(200, {"choices": [{"message": reply_to(body["messages"])}]})
        except RuntimeError as exc:
            self._send(500, {"error": str(exc)})

    def log_message(self, *_args):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 18099
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
