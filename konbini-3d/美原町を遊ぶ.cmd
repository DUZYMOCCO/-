@echo off
python -B "%~dp0scripts\preview.py"
if errorlevel 1 pause
