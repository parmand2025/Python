@echo off
cd /d "%~dp0"
echo Installing/checking dependencies...
python -m pip install -r requirements.txt -q
echo Starting Chess Opener (mobile edition) on http://127.0.0.1:5001
echo Edits to the openings are saved to www\data\openings.json (backups in the backups folder).
python app.py
pause
