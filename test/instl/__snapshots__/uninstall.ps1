# ------------------------------------------------------------------
#    _ _  _ ____ ___ ____ _    _    ____ ____  ___  ____ _  _
#    | |\ | [__   |  |__| |    |    |___ |__/  |  \ |___ |  |
#    | | \| ___]  |  |  | |___ |___ |___ |  \ .|__/ |___  \/
#
#    Install scripts for GitHub releases      https://installer.dev
# ------------------------------------------------------------------
#
# Uninstaller for github.com/installer/demo
#
#   irm https://un.installer.dev/installer/demo/install.ps1 | iex
#
# This script removes installer/demo from your home directory.
# It needs no admin rights and touches nothing outside your user account.
#
# Docs:   https://installer.dev/docs
# Source: https://github.com/installer/installer
#
# installer.dev is not affiliated with the maintainers of installer/demo
# and is not responsible for their software.
# Terms: https://installer.dev/terms
#
# Version: 0000000 - 2000-01-01-000000

& {
    Set-StrictMode -Version 3.0
    $ErrorActionPreference = 'Stop'

    $InstlOrigin = 'https://installer.dev'
    $InstlOwner = 'installer'
    $InstlRepo = 'demo'
    $InstlSlug = 'installer/demo'
    $InstlVersion = if ($env:INSTL_VERSION) { $env:INSTL_VERSION } else { '' }
    $InstlVerbose = if ($env:INSTL_VERBOSE) { $env:INSTL_VERBOSE -eq '1' } else { $false }

    # Shared runtime for the Windows scripts. Runs on Windows PowerShell 5.1 and
    # PowerShell 7. All state lives in $Instl so nothing leaks into the session
    # that ran `irm | iex`.

    # Scripts that work through several installs set Scope to the padded
    # owner/repo, which prefixes progress, warnings and errors, Quiet to print one
    # line per install instead of every step, and Batch so an error stops only the
    # current install.
    $Instl = @{
        Changed = $false
        Waiting = $false
        Scope = ''
        Quiet = $false
        Batch = $false
    }

    # ---- Terminal output -------------------------------------------------------
    # 16-color ANSI so the terminal theme decides the shades (green accent,
    # yellow warnings, red errors); NO_COLOR and
    # FORCE_COLOR are honored. Glyphs fall back to ASCII outside terminals known
    # to render them.

    function Initialize-InstlUi {
        $color = $false
        if ($env:NO_COLOR) {
            $color = $false
        } elseif ($env:FORCE_COLOR -and $env:FORCE_COLOR -ne '0') {
            $color = $true
        } elseif ($Host.UI.SupportsVirtualTerminal -and -not [Console]::IsOutputRedirected) {
            $color = $true
        }
        $e = [char]27
        $Instl.C = @{}
        foreach ($pair in @(@('Reset', '0'), @('Bold', '1'), @('Dim', '2'), @('Red', '31'), @('Green', '32'), @('Yellow', '33'))) {
            $Instl.C[$pair[0]] = if ($color) { "$e[$($pair[1])m" } else { '' }
        }
        $Instl.C.ClearLine = if ($color) { "`r$e[2K" } else { '' }

        $unicode = [bool]($env:WT_SESSION -or $env:TERM_PROGRAM -or $env:ConEmuANSI -eq 'ON')
        if ($unicode) {
            $Instl.G = @{ Head = [string][char]0x25C6; Step = [string][char]0x25C7; Wait = [string][char]0x25D2; Bar = [string][char]0x2502; End = [string][char]0x2514; Warn = [string][char]0x25B2; Error = [string][char]0x25A0; Dot = [string][char]0x00B7; Arrow = [string][char]0x2192 }
        } else {
            $Instl.G = @{ Head = '*'; Step = 'o'; Wait = '~'; Bar = '|'; End = "'-"; Warn = '!'; Error = 'x'; Dot = '-'; Arrow = '->' }
        }
    }

    function Step-InstlSettle {
        if ($Instl.Waiting) {
            Write-Host -NoNewline $Instl.C.ClearLine
            $Instl.Waiting = $false
        }
    }

    function Write-InstlLine([string]$Text) {
        Step-InstlSettle
        Write-Host $Text
    }

    function Format-Em([string]$Text) { "$($Instl.C.Green)$Text$($Instl.C.Reset)" }
    function Format-Dim([string]$Text) { "$($Instl.C.Dim)$Text$($Instl.C.Reset)" }
    function Format-Code([string]$Text) { "$($Instl.C.Bold)$Text$($Instl.C.Reset)" }
    # The command the closing line tells the user to run.
    function Format-Command([string]$Text) { "$($Instl.C.Bold)$($Instl.C.Green)$Text$($Instl.C.Reset)" }

    # Opens the output with a blank line, which sets it apart from the command
    # that started the script.
    function Write-InstlHeader([string]$Title) {
        Write-InstlLine ''
        Write-InstlLine "$($Instl.C.Green)$($Instl.G.Head)$($Instl.C.Reset)  $(Format-Code 'installer.dev') $(Format-Dim $Instl.G.Dot) $Title"
        Write-InstlBar
    }

    function Write-InstlBar { Write-InstlLine (Format-Dim $Instl.G.Bar) }

    function Write-InstlStep([string]$Label, [string]$Value) {
        if ($Instl.Quiet) { return }
        Write-InstlLine ("{0}  {1,-11} {2}" -f "$($Instl.C.Green)$($Instl.G.Step)$($Instl.C.Reset)", $Label, $Value)
    }

    function Write-InstlWait([string]$Text) {
        if ($Instl.C.ClearLine) {
            Step-InstlSettle
            Write-Host -NoNewline "$($Instl.C.Green)$($Instl.G.Wait)$($Instl.C.Reset)  $($Instl.Scope)$(Format-Dim $Text)"
            $Instl.Waiting = $true
        }
    }

    function Write-InstlNote([string]$Text) { Write-InstlLine "$(Format-Dim $Instl.G.Bar)  $Text" }

    # Diagnostics, shown with INSTL_VERBOSE=1 or the /verbose script URL. Users
    # paste this output into public issues, so the profile folder, which holds the
    # user name, shows as %LOCALAPPDATA% or %USERPROFILE%.
    function Write-InstlDebug([string]$Text) {
        if ($InstlVerbose) { Write-InstlLine (Format-Dim "$($Instl.G.Bar)  $($Instl.G.Dot) $(Format-Redacted $Text)") }
    }

    # Replaces the local app data and profile folders wherever they appear in a
    # line. Only a whole path component counts, and the match ignores case like
    # Windows paths do.
    function Format-Redacted([string]$Text) {
        foreach ($name in 'LOCALAPPDATA', 'USERPROFILE') {
            $dir = [Environment]::GetEnvironmentVariable($name)
            if ($dir) {
                $Text = $Text -replace "$([regex]::Escape($dir.TrimEnd('\', '/')))(?=[\\/\s)]|$)", "%$name%"
            }
        }
        return $Text
    }

    function Write-InstlWarn([string]$Text) { Write-InstlLine "$($Instl.C.Yellow)$($Instl.G.Warn)$($Instl.C.Reset)  $($Instl.Scope)$Text" }

    function Write-InstlEnd([string]$Text) { Write-InstlLine "$(Format-Dim $Instl.G.End)  $Text" }

    # Stops the script with an error. Throws instead of calling exit, which would
    # close the caller's PowerShell window. In Batch mode the caller catches the
    # error, goes on with the next install and ends the output itself.
    function Stop-Instl([string]$Message, [string[]]$Details = @()) {
        Write-InstlLine "$($Instl.C.Red)$($Instl.G.Error)$($Instl.C.Reset)  $($Instl.Scope)$(Format-Code $Message)"
        foreach ($detail in $Details) { if ($detail) { Write-InstlNote $detail } }
        if ($Instl.Batch) {
            throw [System.OperationCanceledException]::new("installer.dev: $Message")
        }
        if ($Instl.Changed) {
            Write-InstlEnd "$($Instl.C.Red)Stopped after a partial change$($Instl.C.Reset)"
        } else {
            Write-InstlEnd (Format-Dim 'Nothing was changed')
        }
        throw [System.OperationCanceledException]::new("installer.dev: $Message")
    }

    # Reads an answer from the console. Returns $null when the host cannot ask,
    # as in powershell -NonInteractive.
    function Read-InstlAnswer([string]$Prompt) {
        try { return [string](Read-Host $Prompt) } catch { return $null }
    }

    function Format-Tilde([string]$Path) {
        if ($Path.StartsWith($env:LOCALAPPDATA, [StringComparison]::OrdinalIgnoreCase)) {
            return '%LOCALAPPDATA%' + $Path.Substring($env:LOCALAPPDATA.Length)
        }
        return $Path
    }

    function Format-Size([long]$Bytes) {
        $units = @('B', 'KB', 'MB', 'GB')
        $value = [double]$Bytes
        $i = 0
        while ($value -ge 1000 -and $i -lt 3) { $value /= 1000; $i++ }
        if ($i -eq 0) { return "$Bytes B" }
        return ('{0:0.0} {1}' -f $value, $units[$i]).Replace(',', '.')
    }

    # ---- Host and paths --------------------------------------------------------

    function Get-InstlArch {
        # The machine-wide value names the native CPU even when this PowerShell
        # runs under x64 emulation on ARM64 or as a 32-bit process.
        $native = [Environment]::GetEnvironmentVariable('PROCESSOR_ARCHITECTURE', 'Machine')
        if (-not $native) { $native = $env:PROCESSOR_ARCHITECTURE }
        switch ($native) {
            'AMD64' { return 'x86_64' }
            'ARM64' { return 'arm64' }
            'x86' { return 'i386' }
            default { return $native.ToLowerInvariant() }
        }
    }

    function Test-InstlAvx2 {
        try {
            return [bool][System.Runtime.Intrinsics.X86.Avx2]::IsSupported
        } catch {
            return $true
        }
    }

    function Resolve-InstlHome {
        # A single-quoted or YAML value such as %LOCALAPPDATA%\tools reaches the script unexpanded.
        $base = if ($env:INSTL_HOME) { [Environment]::ExpandEnvironmentVariables($env:INSTL_HOME) } else { Join-Path $env:LOCALAPPDATA 'Programs\instl' }
        if (-not [IO.Path]::IsPathRooted($base)) { Stop-Instl "INSTL_HOME must be an absolute path: $base" }
        $Instl.Home = $base
    }

    function Resolve-InstlPaths {
        Resolve-InstlHome
        $Instl.AppDir = Join-Path $Instl.Home ($InstlSlug -replace '/', '\')
        $Instl.Receipt = Join-Path $Instl.AppDir '.instl-receipt'
        Write-InstlDebug "paths: home=$($Instl.Home) app=$($Instl.AppDir)"
    }

    function Get-InstlReceipt([string]$Key) {
        if (-not (Test-Path -LiteralPath $Instl.Receipt)) { return , @() }
        $values = @()
        foreach ($line in [IO.File]::ReadAllLines($Instl.Receipt)) {
            if ($line.StartsWith("$Key=")) { $values += $line.Substring($Key.Length + 1) }
        }
        return , $values
    }

    # ---- User PATH -------------------------------------------------------------
    # The user PATH is read and written through the registry so entries such as
    # %USERPROFILE%\bin stay unexpanded (REG_EXPAND_SZ); setx would expand and
    # truncate them.

    function Get-InstlUserPath {
        $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment')
        if (-not $key) { return '' }
        try {
            return [string]$key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
        } finally {
            $key.Close()
        }
    }

    function Set-InstlUserPath([string]$Value) {
        $key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Environment')
        try {
            $key.SetValue('Path', $Value, [Microsoft.Win32.RegistryValueKind]::ExpandString)
        } finally {
            $key.Close()
        }
        # Setting any user variable through .NET broadcasts WM_SETTINGCHANGE, so
        # Explorer and new terminals pick up the new PATH without a sign-out.
        [Environment]::SetEnvironmentVariable('INSTL_PATH_REFRESH', '1', 'User')
        [Environment]::SetEnvironmentVariable('INSTL_PATH_REFRESH', $null, 'User')
    }

    function Get-InstlPathEntry([string]$Dir) {
        if ($Dir.StartsWith($env:LOCALAPPDATA + '\', [StringComparison]::OrdinalIgnoreCase)) {
            return '%LOCALAPPDATA%' + $Dir.Substring($env:LOCALAPPDATA.Length)
        }
        return $Dir
    }

    function Test-InstlPathContains([string]$PathValue, [string]$Dir) {
        foreach ($entry in ($PathValue -split ';')) {
            if (-not $entry) { continue }
            $expanded = [Environment]::ExpandEnvironmentVariables($entry).TrimEnd('\')
            if ($expanded -ieq $Dir.TrimEnd('\')) { return $true }
        }
        return $false
    }

    function Remove-InstlPathEntries([string]$PathValue, [string[]]$Dirs) {
        $kept = @()
        foreach ($entry in ($PathValue -split ';')) {
            if (-not $entry) { continue }
            $expanded = [Environment]::ExpandEnvironmentVariables($entry).TrimEnd('\')
            $drop = $false
            foreach ($dir in $Dirs) { if ($expanded -ieq $dir.TrimEnd('\')) { $drop = $true } }
            if (-not $drop) { $kept += $entry }
        }
        return ($kept -join ';')
    }

    # Tests whether a path is a folder or lies inside it. Either may be written
    # with forward slashes.
    function Test-InstlInside([string]$Path, [string]$Folder) {
        $inner = $Path.Replace('/', '\').TrimEnd('\')
        $outer = $Folder.Replace('/', '\').TrimEnd('\')
        return $inner -ieq $outer -or $inner.StartsWith($outer + '\', [StringComparison]::OrdinalIgnoreCase)
    }

    function Remove-InstlFromSessionPath([string[]]$Dirs) {
        $env:Path = Remove-InstlPathEntries $env:Path $Dirs
    }

    # Uninstall flow: removes the app folder and its user PATH entries.

    function Invoke-Instl {
        Initialize-InstlUi
        Write-InstlHeader "$(Format-Code "$InstlOwner/$InstlRepo") $(Format-Dim 'uninstall')"
        Resolve-InstlPaths

        # INSTL_HOME may point at a folder with other content. Only a folder with
        # a receipt is an install.
        if ((Test-Path -LiteralPath $Instl.AppDir) -and -not (Test-Path -LiteralPath $Instl.Receipt) -and
            @(Get-ChildItem -LiteralPath $Instl.AppDir -Force).Count -gt 0) {
            Stop-Instl "$(Format-Tilde $Instl.AppDir) is not an installer.dev install" @('It holds no install receipt, so it was left alone. Remove it yourself if it should go.')
        }

        $removed = $false
        # Only folders of this install leave the PATH, whatever the receipt lists.
        $dirs = @($Instl.AppDir)
        foreach ($dir in (Get-InstlReceipt 'path')) {
            if ((Test-InstlInside $dir $Instl.AppDir) -and $dirs -notcontains $dir) { $dirs += $dir }
        }
        if (Test-Path -LiteralPath $Instl.AppDir) {
            $version = Get-InstlReceipt 'version'
            try {
                Remove-Item -LiteralPath $Instl.AppDir -Recurse -Force
            } catch {
                Stop-Instl "Could not remove $(Format-Tilde $Instl.AppDir)" @('A program from this install is probably still running. Close it and run the command again.')
            }
            $Instl.Changed = $true
            $parent = Split-Path -Parent $Instl.AppDir
            if (-not (Get-ChildItem -LiteralPath $parent -Force)) { Remove-Item -LiteralPath $parent }
            $suffix = if ($version.Count -gt 0) { ' ' + (Format-Dim "$($Instl.G.Dot) $($version[0])") } else { '' }
            Write-InstlStep 'Removed' "$(Format-Tilde $Instl.AppDir)$suffix"
            $removed = $true
        }
        $userPath = Get-InstlUserPath
        $cleaned = Remove-InstlPathEntries $userPath $dirs
        if ($cleaned -ne (@($userPath -split ';' | Where-Object { $_ }) -join ';')) {
            Set-InstlUserPath $cleaned
            Write-InstlStep 'PATH' 'removed its folder from the user PATH'
            $removed = $true
        }
        Remove-InstlFromSessionPath $dirs

        Write-InstlBar
        if ($removed) {
            Write-InstlEnd 'Done'
        } else {
            Write-InstlEnd "$InstlOwner/$InstlRepo is not installed in $(Format-Tilde $Instl.Home)"
        }
    }

    Invoke-Instl
}
