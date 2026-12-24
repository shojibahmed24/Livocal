@echo off
rem Portable Livocal toolchain for cmd.exe. Use: call livocal-env.cmd
set "JAVA_HOME=G:\src\jdk-17"
set "ANDROID_HOME=G:\Android\Sdk"
set "ANDROID_SDK_ROOT=G:\Android\Sdk"
set "ANDROID_USER_HOME=G:\livocal-env\android-home"
set "GRADLE_USER_HOME=G:\.gradle"
set "PUB_CACHE=G:\livocal-env\pub-cache-livocal"
set "npm_config_cache=G:\livocal-env\npm-cache"
set "FLUTTER_ROOT=G:\src\flutter"
set "PATH=G:\src\flutter\bin;H:\FormPilotTools\node-v26.13.0-win-x64;H:\FormPilotTools\bin;H:\FormPilotTools\git\cmd;H:\FormPilotTools\git\bin;G:\src\jdk-17\bin;G:\Android\Sdk\platform-tools;%PATH%"
if exist "G:\livocal-env\gh\gh.exe" set "PATH=G:\livocal-env\gh;%PATH%"
echo Livocal portable toolchain ready (no C: dependency).
