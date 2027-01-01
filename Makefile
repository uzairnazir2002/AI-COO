.PHONY: lock pii-key backend-test backend-lint migration-safety frontend-lint frontend-build precommit smoke verify-runtime check backup restore-drill

lock:
	cd backend && uv pip compile --universal --python-version 3.12 pyproject.toml -o requirements.lock
	cd backend && uv pip compile --universal --python-version 3.12 --extra dev -c requirements.lock pyproject.toml -o requirements-dev.lock

pii-key:
	@python -c "import base64,os; print('primary:'+base64.urlsafe_b64encode(os.urandom(32)).decode())"

backend-test:
	cd backend && ..\.venv\Scripts\python.exe -m pytest app/tests -q

backend-lint:
	cd backend && ..\.venv\Scripts\python.exe -m ruff check app

migration-safety:
	cd backend && ..\.venv\Scripts\python.exe scripts/migration_safety_check.py

frontend-lint:
	cd frontend && npm run lint

frontend-build:
	cd frontend && npm run build

precommit:
	pre-commit run --all-files

smoke:
	..\.venv\Scripts\python.exe scripts/smoke_mvp.py --base-url http://localhost:8000/api/v1

verify-runtime:
	.\.venv\Scripts\python.exe scripts/verify_runtime.py --api-base-url http://localhost:8000/api/v1 --frontend-base-url http://localhost:3000

check: backend-test frontend-lint frontend-build

backup:
	bash scripts/ops/backup_postgres.sh
	bash scripts/ops/backup_minio.sh

restore-drill:
	bash scripts/ops/restore_drill.sh $(PG_DUMP) $(MINIO_BACKUP)
