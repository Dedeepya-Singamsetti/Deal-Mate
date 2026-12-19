# Start DEAL-MATE Backend + Frontend server
Write-Host "Starting DEAL-MATE on http://127.0.0.1:8000 ..." -ForegroundColor Cyan
& "$PSScriptRoot\backend\.venv\Scripts\uvicorn.exe" app.main:app --app-dir "$PSScriptRoot\backend" --host 127.0.0.1 --port 8000 --reload
