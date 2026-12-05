@echo off
call "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" >nul
cl /nologo /W4 /Zi /EHsc /utf-8 /D_CRT_SECURE_NO_WARNINGS /Iinclude /Fe:tests\smoke_no_driver.exe /Fd:tests\smoke_no_driver.pdb tests\smoke_no_driver.cpp
if errorlevel 1 exit /b 1
tests\smoke_no_driver.exe
