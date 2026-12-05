@echo off
REM Build interception-core Win32 DLL: Win32\lingbuilder.interception.core.dll
call "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars32.bat" >nul
if not exist Win32 mkdir Win32
cl /nologo /W4 /EHsc /utf-8 /D_CRT_SECURE_NO_WARNINGS /Iinclude /LD /Fe:Win32\lingbuilder.interception.core.dll src\interception_core.cpp src\install_guide.cpp
if errorlevel 1 exit /b 1
del /q *.obj *.lib *.exp 2>nul
echo Win32 build OK: Win32\lingbuilder.interception.core.dll
