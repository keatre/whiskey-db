# -----------------------------------------------------------
# Whiskey-DB Makefile
# Shortcuts for local dev, builds, tests, and releases
# -----------------------------------------------------------

# Variables (can be overridden, e.g. make release v=1.1.0)
VERSION ?= $(v)
DOCKER ?= docker
PYTHON ?= python3

PR_VERSION_RAW := $(shell sed -nE 's/^## \[v?([0-9]+\.[0-9]+\.[0-9]+)\].*/\1/p' CHANGELOG.md | head -1)
PR_VERSION := $(strip $(PR_VERSION_RAW))
ifeq ($(PR_VERSION),)
PR_VERSION := local
endif
PR_BRANCH := pr/pr-ready-v$(PR_VERSION)

# --- HELP ---
help:
	@echo "Available targets:"
	@echo "  make web-dev        # Run Next.js dev server (port 3000)"
	@echo "  make api-dev        # Run FastAPI dev server (port 8000)"
	@echo "  make image-build    # Build the unified whiskey image (root Dockerfile)"
	@echo "  make up             # Start stack via docker-compose"
	@echo "  make deploy         # Pull and start the published image"
	@echo "  make down           # Stop stack"
	@echo "  make api-test       # Run backend pytest suite"
	@echo "  make lint           # Run Ruff (API) and TypeScript check (web)"
	@echo "  make test           # Run full test suite (API pytest + web build check)"
	@echo "  make test-code      # Bootstrap venv and run Ruff + pytest (logs to logs/whiskey_db.log)"
	@echo "  make clean          # Remove build artifacts"
	@echo "  make prepare-pr     # Stash dev docs, create PR branch, and push"
	@echo "  make release v=1.2.0  # Start a release branch from main"
	@echo "  make newbranch      # Start a release branch interactively"
	@echo "  make ssh-agent      # Restart ssh-agent with a 2h lifetime"

# --- DEV ---
web-dev:
	cd web && npm run dev

api-dev:
	cd api && uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# --- DOCKER BUILDS ---
image-build:
	$(DOCKER) build -t whiskey-db:dev .

.PHONY: image-build

# --- STACK ---
up:
	docker compose up -d --build

.PHONY: deploy
deploy:
	docker compose -f docker-compose.yml -f compose.release.yml up -d --no-build --pull always whiskey

down:
	docker compose down

# --- TESTS ---
api-test:
	cd api && pytest -q --maxfail=1

test: api-test
	@echo "▶ Running frontend type-check and build..."
	cd web && npx tsc --noEmit && npm run build

.PHONY: test-code
test-code:
	@echo "▶ Running local CI checks via scripts/run_ci_checks.py"
	$(PYTHON) scripts/run_ci_checks.py

# --- LINT ---
lint:
	cd api && ruff check .
	cd web && npx tsc --noEmit

# --- RELEASE ---
.PHONY: release
release:
	$(PYTHON) scripts/new_release_branch.py "$(VERSION)"

# --- CLEAN ---
clean:
	rm -rf web/node_modules web/.next
	find . -type d -name "__pycache__" -exec rm -rf {} +
	find . -type d -name "*.egg-info" -exec rm -rf {} +

.PHONY: newbranch
newbranch:
	$(PYTHON) scripts/new_release_branch.py

.PHONY: ssh-agent
ssh-agent:
	@if ssh-add -l >/dev/null 2>&1; then \
		echo "🧹 Removing keys from existing ssh-agent"; \
		ssh-add -D >/dev/null; \
	fi
	@if [ -n "$$SSH_AGENT_PID" ]; then \
		echo "🛑 Stopping existing ssh-agent ($$SSH_AGENT_PID)"; \
		ssh-agent -k >/dev/null; \
	fi
	@echo "🔐 Starting new ssh-agent (expires in 2h)";
	@ssh-agent -s -t 7200

.PHONY: prepare-pr
prepare-pr:
	@echo "📦 Stashing dev-only docs so PR diff stays clean"
	@paths=""; \
	doc_status=$$(git status --porcelain -- dev-docs 2>/dev/null || true); \
	if [ -n "$$doc_status" ]; then \
		paths="dev-docs $$paths"; \
	fi; \
	roadmap_status=$$(git status --porcelain -- ROADMAP.md 2>/dev/null || true); \
	if [ -n "$$roadmap_status" ]; then \
		paths="ROADMAP.md $$paths"; \
	fi; \
	if [ -n "$$paths" ]; then \
		git stash push --include-untracked -- $$paths >/dev/null && echo "   • Stashed $$paths"; \
	else \
		echo "   • No dev-only docs to stash"; \
	fi
	@if ! git diff --quiet || ! git diff --cached --quiet; then \
		echo "   ! Working tree still has other changes. Commit or stash them before preparing the PR."; \
		exit 1; \
	fi
	@branch="$(PR_BRANCH)"; \
	current_branch=$$(git rev-parse --abbrev-ref HEAD); \
	if [ "$$current_branch" != "$$branch" ]; then \
		echo "🌿 Creating PR branch $$branch"; \
		git checkout -B "$$branch"; \
	else \
		echo "🌿 Already on PR branch $$branch"; \
	fi
	@echo "🚀 Pushing $(PR_BRANCH) to origin"
	@git push -u origin "$(PR_BRANCH)"
	@echo "✅ PR branch ready. Run 'git stash pop' after the PR to restore docs."
