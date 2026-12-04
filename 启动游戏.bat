@echo off
rem Start the game through the local server (enables the PixiJS renderer when a GPU is available).
cd /d "%~dp0"
start "" http://localhost:8642/
python serve.py 8642
