@echo off
REM Build interception-core x64 DLL: x64\lingbuilder.interception.core.dll
call "C:\Program Files\Microsoft Visual Studio\18\Community\VC\Auxiliary\Build\vcvars64.bat" >nul
if not exist x64 mkdir x64
cl /nologo /W4 /EHsc /utf-8 /D_CRT_SECURE_NO_WARNINGS /Iinclude /LD /Fe:x64\lingbuilder.interception.core.dll src\interception_core.cpp src\install_guide.cpp
if errorlevel 1 exit /b 1
del /q *.obj *.lib *.exp 2>nul
echo x64 build OK: x64\lingbuilder.interception.core.dll
