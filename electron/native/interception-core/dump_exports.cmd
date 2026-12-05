@echo off
call "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" >nul
dumpbin /exports x64\lingbuilder.interception.core.dll > exports_x64.txt
dumpbin /exports Win32\lingbuilder.interception.core.dll > exports_win32.txt
