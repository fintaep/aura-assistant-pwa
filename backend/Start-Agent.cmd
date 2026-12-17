@echo off
if not defined KAIROZ_WORKSPACE set "KAIROZ_WORKSPACE=%~dp0.."
node "%~dp0server.cjs"
