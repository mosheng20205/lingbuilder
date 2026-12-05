@echo off
call "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" >nul
del /q tests\selftest.exe tests\selftest.pdb 2>nul
cl /nologo /W4 /Zi /EHsc /utf-8 /D_CRT_SECURE_NO_WARNINGS /Iinclude /Fe:tests\selftest.exe /Fd:tests\selftest.pdb tests\selftest.cpp
if errorlevel 1 exit /b 1
tests\selftest.exe
