# ------------------------------------------------------------------
#    _ _  _ ____ ___ ____ _    _    ____ ____  ___  ____ _  _
#    | |\ | [__   |  |__| |    |    |___ |__/  |  \ |___ |  |
#    | | \| ___]  |  |  | |___ |___ |___ |  \ .|__/ |___  \/
#
#    Install scripts for GitHub releases      https://installer.dev
# ------------------------------------------------------------------
#
# Updater for every installer.dev install
#
#   irm https://update.installer.dev/install.ps1 | iex
#
# This script updates every installer.dev install in your home directory to its latest release.
# Pinned installs keep their version.
# It needs no admin rights and touches nothing outside your user account.
#
# Docs:   https://installer.dev/docs
# Source: https://github.com/installer/installer
#
# installer.dev only fetches releases that the maintainers of each project
# published on GitHub. It is not affiliated with them, does not review
# their releases and is not responsible for their software.
# Terms: https://installer.dev/terms
#
# Version: 0000000 - 2000-01-01-000000

& {
    Set-StrictMode -Version 3.0
    $ErrorActionPreference = 'Stop'

    $InstlOrigin = 'https://installer.dev'
    $InstlOwner = ''
    $InstlRepo = ''
    $InstlSlug = ''
    $InstlVersion = ''
    $InstlMatch = ''
    $InstlVerbose = $env:INSTL_VERBOSE -eq '1'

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

    # ---- Release lookup --------------------------------------------------------
    # The lookup runs on this machine, against the public GitHub API.
    # GITHUB_TOKEN or GH_TOKEN raises the rate limit; it is only sent to
    # api.github.com.

    function Invoke-InstlApi([string]$Path) {
        $url = "https://api.github.com$Path"
        $headers = @{ 'Accept' = 'application/vnd.github+json'; 'X-GitHub-Api-Version' = '2022-11-28'; 'User-Agent' = 'installer.dev' }
        $token = if ($env:GITHUB_TOKEN) { $env:GITHUB_TOKEN } elseif ($env:GH_TOKEN) { $env:GH_TOKEN } else { '' }
        # The token becomes a header value. .NET rejects one with a quote or a line
        # break in it, with an error that does not name the cause.
        if ($token -match '[^A-Za-z0-9_.=+/~-]') {
            Stop-Instl 'GITHUB_TOKEN or GH_TOKEN holds characters that no GitHub token has' @('Check it for quotes, spaces and line breaks, or unset it.')
        }
        if ($token) { $headers['Authorization'] = "Bearer $token" }
        Write-InstlDebug ("GET $url" + $(if ($token) { ' (with token)' } else { '' }))
        for ($attempt = 1; ; $attempt++) {
            try {
                $body = Invoke-RestMethod -Uri $url -Headers $headers -UseBasicParsing -TimeoutSec 60
                return @{ Status = 200; Body = $body; Message = '' }
            } catch {
                $status = Get-InstlHttpStatus $_
                $message = ''
                if ($_.ErrorDetails -and $_.ErrorDetails.Message) {
                    try { $message = [string](ConvertFrom-Json $_.ErrorDetails.Message).message } catch { $message = '' }
                }
                if ($status -eq 0) { $message = $_.Exception.Message }
                Write-InstlDebug "HTTP $status $message"
                if ((Test-InstlTransient $status) -and $attempt -lt 3) {
                    Start-Sleep -Seconds 1
                    continue
                }
                return @{ Status = $status; Body = $null; Message = $message }
            }
        }
    }

    # The HTTP status of a failed web request, or 0 when no answer arrived.
    function Get-InstlHttpStatus($ErrorRecord) {
        $response = $ErrorRecord.Exception.PSObject.Properties['Response']
        if ($response -and $response.Value) { return [int]$response.Value.StatusCode }
        return 0
    }

    # Tests whether a failed request is worth another try: no answer, or an
    # error on the server's side.
    function Test-InstlTransient([int]$Status) {
        return $Status -eq 0 -or $Status -ge 500
    }

    # Tests whether a download URL points at GitHub.
    function Test-InstlGitHubUrl([string]$Url) {
        return $Url -match '^https://(github\.com|objects\.githubusercontent\.com)/'
    }

    function Get-InstlRelease {
        $pinned = $InstlVersion -and $InstlVersion -ne 'latest'
        if ($pinned) {
            if ($InstlVersion -notmatch '^[A-Za-z0-9._+/-]+\z' -or $InstlVersion.Contains('..')) { Stop-Instl "INSTL_VERSION is not a valid release tag: $InstlVersion" }
            $path = "/repos/$InstlOwner/$InstlRepo/releases/tags/$InstlVersion"
        } else {
            $path = "/repos/$InstlOwner/$InstlRepo/releases/latest"
        }
        Write-InstlWait 'Looking up the release'
        $result = Invoke-InstlApi $path
        $releases = "https://github.com/$InstlOwner/$InstlRepo/releases"
        switch ($result.Status) {
            200 { return $result.Body }
            404 {
                $repo = Invoke-InstlApi "/repos/$InstlOwner/$InstlRepo"
                if ($repo.Status -eq 404) {
                    Stop-Instl "Repository $InstlOwner/$InstlRepo not found" @("It may be private, renamed or deleted. Check $(Format-Em "https://github.com/$InstlOwner/$InstlRepo")")
                } elseif ($pinned) {
                    Stop-Instl "Release $InstlVersion not found in $InstlOwner/$InstlRepo" @("See the published releases at $(Format-Em $releases)")
                } else {
                    Stop-Instl "$InstlOwner/$InstlRepo has no published release" @("Drafts and pre-releases are not installed. Releases: $(Format-Em $releases)")
                }
            }
            401 { Stop-Instl 'GitHub rejected the token in GITHUB_TOKEN or GH_TOKEN' @('Unset it or replace it with a valid token.') }
            { $_ -eq 403 -or $_ -eq 429 } {
                if ($result.Message -match 'rate limit') {
                    Stop-Instl 'GitHub API rate limit reached' @('Anonymous requests are limited to 60 per hour per IP address.', 'Wait a while, or set $env:GITHUB_TOKEN to a GitHub token and run the command again.')
                }
                Stop-Instl "GitHub refused the request (HTTP $($result.Status))" @($result.Message)
            }
            0 { Stop-Instl 'Could not reach api.github.com' @('Check your network connection and proxy settings.', $result.Message) }
            default { Stop-Instl "GitHub returned HTTP $($result.Status)" @($result.Message) }
        }
    }

    # ---- Asset choice ----------------------------------------------------------
    # A port of the rules in the POSIX installer's assets.awk; keep both in sync.

    $InstlArchOf = @{
        'amd64' = 'x86_64'; 'x64' = 'x86_64'; '64bit' = 'x86_64'
        'i386' = 'i386'; 'i486' = 'i386'; 'i586' = 'i386'; 'i686' = 'i386'; '386' = 'i386'; 'x86' = 'i386'; '32bit' = 'i386'; 'ia32' = 'i386'
        'arm64' = 'arm64'
        'armv7' = 'armv7'; 'armv7l' = 'armv7'; 'armv7hl' = 'armv7'; 'armv7a' = 'armv7'; 'armhf' = 'armv7'
        'arm' = 'armv6'; 'armv6' = 'armv6'; 'armv6l' = 'armv6'; 'armv6hl' = 'armv6'
        'armv5' = 'armv5'; 'armv5te' = 'armv5'; 'armel' = 'armv5'
        'riscv64' = 'riscv64'; 'riscv64gc' = 'riscv64'
        'ppc64le' = 'ppc64le'; 'ppc64el' = 'ppc64le'; 'powerpc64le' = 'ppc64le'; 'ppc64' = 'ppc64'; 's390x' = 's390x'
        'loong64' = 'loong64'; 'loongarch64' = 'loong64'
        'mips' = 'mips'; 'mipsle' = 'mipsle'; 'mipsel' = 'mipsle'; 'mips64' = 'mips64'; 'mips64le' = 'mips64le'; 'mips64el' = 'mips64le'
        'universal' = 'universal'; 'all' = 'universal'; 'fat' = 'universal'
    }
    $InstlOsWords = @('linux', 'darwin', 'macos', 'macosx', 'osx', 'mac', 'windows', 'win', 'freebsd', 'netbsd', 'openbsd', 'dragonfly', 'illumos', 'solaris')
    $InstlSkipWords = @('debug', 'dbg', 'symbols', 'pdb', 'dsym', 'source', 'sources', 'src')

    function Split-InstlTokens([string]$Name) {
        $s = $Name.ToLowerInvariant()
        $s = $s -replace 'x86[-_]64', 'amd64' -replace 'aarch64', 'arm64' -replace '64-bit', '64bit' -replace '32-bit', '32bit'
        return , @($s -split '[^a-z0-9]+' | Where-Object { $_ })
    }

    # Returns @(os, impliedArch) for a token, or $null when it names no OS.
    function Get-InstlTokenOs([string]$Token) {
        $base = $Token
        $suffix = ''
        if ($Token -match '^(.*?)([0-9]+)$') { $base = $Matches[1]; $suffix = $Matches[2] }
        if ($InstlOsWords -notcontains $base) { return $null }
        $implied = ''
        if ($suffix -eq '64') { $implied = 'x86_64' }
        elseif ($suffix -eq '32') { $implied = 'i386' }
        elseif ($suffix -and $base -ne 'macos' -and $base -ne 'macosx') { return $null }
        $os = $base
        if (@('macos', 'macosx', 'osx', 'mac') -contains $base) { $os = 'darwin' }
        if ($base -eq 'win') { $os = 'windows' }
        return , @($os, $implied)
    }

    function Get-InstlFormat([string]$Lower) {
        if ($Lower -match '\.(tar\.gz|tgz)$') { return 'tar.gz' }
        if ($Lower -match '\.zip$') { return 'zip' }
        if ($Lower -match '\.exe$') { return 'exe' }
        return ''
    }

    function Get-InstlArchScore([string]$AssetArch, [string]$HostArch) {
        if (-not $AssetArch) { return @{ Score = $(if ($HostArch -eq 'x86_64') { 20 } else { 10 }); Note = '' } }
        if ($AssetArch -eq $HostArch) { return @{ Score = 100; Note = '' } }
        if ($HostArch -eq 'arm64' -and $AssetArch -eq 'x86_64') { return @{ Score = 40; Note = 'emulation' } }
        return $null
    }

    # The tar that ships with Windows 10 and later, or the first one on PATH.
    # A GNU tar on PATH (Git for Windows) reads "C:\..." as a host name. The
    # lookup runs once, a search of PATH for every asset would add up.
    function Get-InstlTar {
        if (-not $Instl.ContainsKey('Tar')) {
            $Instl.Tar = $null
            $system = if ($env:SystemRoot) { Join-Path $env:SystemRoot 'System32\tar.exe' } else { '' }
            if ($system -and (Test-Path -LiteralPath $system)) {
                $Instl.Tar = $system
            } else {
                $found = Get-Command tar.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
                if ($found) { $Instl.Tar = $found.Source }
            }
        }
        return $Instl.Tar
    }

    # Rates one asset name; returns $null when it does not fit this machine.
    function Measure-InstlAsset([string]$Name, [string]$HostArch, [bool]$Avx2, [string]$Repo) {
        $lower = $Name.ToLowerInvariant()
        $format = Get-InstlFormat $lower
        if (-not $format) { return $null }
        $formatScore = @{ 'zip' = 10; 'tar.gz' = 8; 'exe' = 6 }[$format]
        if ($format -eq 'tar.gz' -and -not (Get-InstlTar)) { return $null }

        # Tokens inside the repo name never describe the platform ("mac-tool").
        $body = $lower
        if ($lower.StartsWith($Repo, [StringComparison]::Ordinal)) { $body = $lower.Substring($Repo.Length) }
        $assetOs = ''
        $assetArch = ''
        $implied = $false
        $libc = ''
        $score = 0
        foreach ($t in (Split-InstlTokens $body)) {
            if ($InstlSkipWords -contains $t) { return $null }
            $os = Get-InstlTokenOs $t
            if ($os) {
                if (-not $assetOs) { $assetOs = $os[0] }
                if ($os[1] -and -not $assetArch) { $assetArch = $os[1]; $implied = $true }
                continue
            }
            if ($InstlArchOf.ContainsKey($t)) {
                if (-not $assetArch -or $implied) { $assetArch = $InstlArchOf[$t]; $implied = $false }
                continue
            }
            if ($t -eq 'msvc') { $libc = 'msvc' }
            elseif ($t -eq 'android') { return $null }
            elseif ($t -eq 'profile') { $score -= 50 }
            elseif ($t -eq 'baseline') { $score += $(if ($Avx2) { -5 } else { 5 }) }
        }
        if ($assetOs -ne 'windows') { return $null }
        $arch = Get-InstlArchScore $assetArch $HostArch
        if (-not $arch) { return $null }
        $score += $arch.Score + $formatScore
        if ($libc -eq 'msvc') { $score += 5 }

        # Prefer the plain build over variants such as "<repo>-extended-...".
        if ($lower.StartsWith($Repo, [StringComparison]::Ordinal)) {
            $rest = $lower.Substring($Repo.Length) -replace 'x86[-_]64', 'amd64' -replace 'aarch64', 'arm64'
            if ($rest -match '^[^a-z0-9]+([a-z0-9]+)') {
                $next = $Matches[1]
                if ($next -match '^v?[0-9]' -or (Get-InstlTokenOs $next) -or $InstlArchOf.ContainsKey($next)) { $score += 15 }
            }
        }
        return @{ Score = $score; Format = $format; Note = $arch.Note }
    }

    function Get-InstlSumsRank([string]$Lower, [string]$BestLower) {
        $stem = $BestLower -replace '\.(tar\.gz|tgz|zip|exe)$', ''
        if (@("$BestLower.sha256", "$BestLower.sha256sum") -contains $Lower) { return 4 }
        if (@("$stem.sha256", "$stem.sha256sum") -contains $Lower) { return 3 }
        if ($Lower -match '\.(sig|asc|pem|bundle|json|sbom|minisig)$') { return 0 }
        $rank = 0
        foreach ($t in (Split-InstlTokens $Lower)) {
            if (Get-InstlTokenOs $t) { return 0 }
            if (@('sha256sums', 'sha256sum', 'shasums256', 'sha256') -contains $t) { $rank = 2 }
            elseif (@('checksums', 'checksum', 'sums') -contains $t -and $rank -lt 1) { $rank = 1 }
        }
        return $rank
    }

    # Tests whether a file name contains every comma-separated term of
    # $InstlMatch, ignoring case. An empty match takes every name.
    function Test-InstlMatch([string]$Name) {
        foreach ($term in ($InstlMatch -split ',')) {
            if ($term -and $Name.IndexOf($term, [StringComparison]::OrdinalIgnoreCase) -lt 0) { return $false }
        }
        return $true
    }

    function Select-InstlAsset($Release, [string]$HostArch, [bool]$Avx2) {
        $repo = $InstlRepo.ToLowerInvariant()
        $best = $null
        foreach ($asset in @($Release.assets)) {
            $rating = Measure-InstlAsset $asset.name $HostArch $Avx2 $repo
            if (-not $rating) { continue }
            if (-not (Test-InstlMatch $asset.name)) {
                Write-InstlDebug "no match: $($asset.name)"
                continue
            }
            Write-InstlDebug "candidate: $($rating.Score) $($asset.name)"
            if (-not $best -or $rating.Score -gt $best.Score -or
                ($rating.Score -eq $best.Score -and ($asset.name.Length -lt $best.Asset.name.Length -or
                    ($asset.name.Length -eq $best.Asset.name.Length -and [string]::CompareOrdinal($asset.name, $best.Asset.name) -lt 0)))) {
                $best = @{ Asset = $asset; Score = $rating.Score; Format = $rating.Format; Note = $rating.Note }
            }
        }
        if (-not $best) { return $null }

        $bestLower = $best.Asset.name.ToLowerInvariant()
        $best.Sums = $null
        $sumsRank = 0
        foreach ($asset in @($Release.assets)) {
            $rank = Get-InstlSumsRank $asset.name.ToLowerInvariant() $bestLower
            if ($rank -gt $sumsRank -or ($rank -eq $sumsRank -and $rank -gt 0 -and $asset.name.Length -lt $best.Sums.name.Length)) {
                $sumsRank = $rank
                $best.Sums = $asset
            }
        }
        return $best
    }

    # Command name for a file name: names that carry a platform get cut before
    # their first OS, arch or version token ("jq-windows-amd64.exe" -> "jq").
    function Get-InstlCommandName([string]$FileName) {
        $name = $FileName -replace '\.exe$', ''
        $tokens = Split-InstlTokens $name
        $platform = $false
        for ($i = 1; $i -lt $tokens.Count; $i++) {
            if ((Get-InstlTokenOs $tokens[$i]) -or $InstlArchOf.ContainsKey($tokens[$i])) { $platform = $true }
        }
        if (-not $platform) { return $name }
        $segments = [regex]::Split($name, '(?=[-_.])')
        $out = $segments[0]
        for ($i = 1; $i -lt $segments.Count; $i++) {
            $seg = $segments[$i].Substring(1).ToLowerInvariant()
            if ($seg -match '^v?[0-9]' -or (Get-InstlTokenOs $seg) -or $InstlArchOf.ContainsKey($seg) -or $seg -eq 'x86' -or $seg -eq 'aarch64') { break }
            $out += $segments[$i]
        }
        return $out
    }

    # ---- Verification ----------------------------------------------------------

    function Test-InstlChecksum([string]$File, $Choice) {
        $actual = (Get-FileHash -Algorithm SHA256 -LiteralPath $File).Hash.ToLowerInvariant()
        $digestProperty = $Choice.Asset.PSObject.Properties['digest']
        $digest = if ($digestProperty) { [string]$digestProperty.Value } else { '' }
        if ($digest -like 'sha256:*') {
            $expected = $digest.Substring(7).ToLowerInvariant()
            Write-InstlDebug "sha256 expected=$expected actual=$actual (GitHub digest)"
            if ($actual -ne $expected) { Stop-Instl "Checksum mismatch for $($Choice.Asset.name)" @("expected $expected", "received $actual", 'The download was discarded.') }
            return 'GitHub digest'
        }
        if ($Choice.Sums) {
            $sumsFile = Join-Path $Instl.Temp 'sums'
            Invoke-InstlDownload $Choice.Sums.browser_download_url $sumsFile
            $lines = @([IO.File]::ReadAllLines($sumsFile) | Where-Object { $_.Trim() })
            $listedNamed = $false; $okNamed = $false; $listedAny = $false; $okAny = $false
            foreach ($line in $lines) {
                $fields = @($line -split '\s+' | Where-Object { $_ })
                $named = $false
                foreach ($f in $fields) {
                    if (($f -replace '^\*', '' -replace '^\(', '' -replace '\)$', '' -replace '^.*/', '') -ceq $Choice.Asset.name) { $named = $true }
                }
                foreach ($f in $fields) {
                    $h = $f.ToLowerInvariant()
                    if ($h -notmatch '^[0-9a-f]{64}$') { continue }
                    if ($named) { $listedNamed = $true; if ($h -eq $actual) { $okNamed = $true } }
                    $listedAny = $true
                    if ($h -eq $actual) { $okAny = $true }
                }
            }
            $result = 'missing'
            if ($listedNamed) { $result = $(if ($okNamed) { 'ok' } else { 'mismatch' }) }
            elseif ($lines.Count -eq 1 -and $listedAny) { $result = $(if ($okAny) { 'ok' } else { 'mismatch' }) }
            Write-InstlDebug "sha256 actual=$actual checksum file=$($Choice.Sums.name) result=$result"
            if ($result -eq 'ok') { return $Choice.Sums.name }
            if ($result -eq 'mismatch') { Stop-Instl "Checksum mismatch for $($Choice.Asset.name)" @("$($Choice.Sums.name) lists a different SHA-256.", 'The download was discarded.') }
            $Instl.UnverifiedReason = "$($Choice.Sums.name) does not list $($Choice.Asset.name)"
            return ''
        }
        $Instl.UnverifiedReason = 'the release publishes no checksum'
        return ''
    }

    function Invoke-InstlDownload([string]$Url, [string]$OutFile) {
        Write-InstlDebug "GET $Url"
        for ($attempt = 1; ; $attempt++) {
            try {
                Invoke-WebRequest -Uri $Url -OutFile $OutFile -UseBasicParsing -Headers @{ 'User-Agent' = 'installer.dev' }
                return
            } catch {
                if ((Test-InstlTransient (Get-InstlHttpStatus $_)) -and $attempt -lt 3) {
                    Start-Sleep -Seconds 1
                    continue
                }
                Stop-Instl "Could not download $Url" @($_.Exception.Message)
            }
        }
    }

    # ---- Install ---------------------------------------------------------------

    function Get-InstlCommands([string]$Root) {
        # -Filter also matches longer extensions such as ".exe_". Setup programs
        # go by their whole name ("setup.exe", Inno Setup's "unins000.exe"), so a
        # command such as "installer-demo.exe" stays. A name with a control
        # character would be printed to the terminal as it is. In a folder,
        # "tool.exe" comes before "tool-windows-amd64.exe", which would be renamed
        # to the same name.
        $files = @(Get-ChildItem -LiteralPath $Root -Recurse -Depth 2 -File -Filter '*.exe' |
                Where-Object { $_.Extension -ieq '.exe' -and $_.Name -notmatch '^(unins\d*|uninstall(er)?|setup|install(er)?)\.exe$' -and $_.Name -notmatch '\p{C}' } |
                Sort-Object { ($_.FullName.Substring($Root.Length) -split '\\').Count }, { "$(Get-InstlCommandName $_.Name).exe" -ne $_.Name }, FullName)
        $seen = @{}
        $commands = @()
        foreach ($file in $files) {
            $name = Get-InstlCommandName $file.Name
            if ($seen.ContainsKey($name)) { continue }
            $seen[$name] = $true
            $commands += @{ File = $file.FullName.Substring($Root.Length).TrimStart('\'); Name = $name }
        }
        return , $commands
    }

    function Expand-InstlAsset([string]$Archive, [string]$Format, [string]$AssetName) {
        $stage = Join-Path $Instl.Temp 'stage'
        New-Item -ItemType Directory -Path $stage | Out-Null
        Write-InstlDebug "unpacking $Format into $stage"
        try {
            switch ($Format) {
                'zip' {
                    # Expand-Archive takes twice as long on an archive with thousands of files.
                    Add-Type -AssemblyName System.IO.Compression.FileSystem
                    [IO.Compression.ZipFile]::ExtractToDirectory($Archive, $stage)
                }
                'tar.gz' {
                    & (Get-InstlTar) -xzf $Archive -C $stage
                    if ($LASTEXITCODE -ne 0) { throw "tar.exe exited with $LASTEXITCODE" }
                }
                'exe' { Copy-Item -LiteralPath $Archive -Destination (Join-Path $stage ((Get-InstlCommandName $AssetName) + '.exe')) }
            }
        } catch {
            Stop-Instl "Could not unpack $AssetName" @($_.Exception.Message)
        }
        # The folder macOS adds to zip files holds no part of the program.
        Remove-Item -LiteralPath (Join-Path $stage '__MACOSX') -Recurse -Force -ErrorAction SilentlyContinue
        # An archive that wraps everything in one folder gets that folder
        # unwrapped, unless the folder is a link to somewhere else.
        $entries = @(Get-ChildItem -LiteralPath $stage -Force)
        if ($entries.Count -eq 1 -and $entries[0].PSIsContainer -and -not ($entries[0].Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            return $entries[0].FullName
        }
        return $stage
    }

    function Add-InstlToPath([string[]]$Dirs) {
        $userPath = Get-InstlUserPath
        $missing = @($Dirs | Where-Object { -not (Test-InstlPathContains $userPath $_) })
        if ($missing.Count -eq 0) {
            Write-InstlDebug 'already on the user PATH'
            foreach ($dir in $Dirs) { if (-not (Test-InstlPathContains $env:Path $dir)) { $env:Path = "$env:Path;$dir" } }
            return
        }

        $mode = switch -regex ("$env:INSTL_MODIFY_PATH") {
            '^(all|current|yes|y|1|2)$' { 'yes' }
            '^(no|n|0)$' { 'no' }
            '^$' { '' }
            default { Stop-Instl "INSTL_MODIFY_PATH must be all, current or no, not ""$env:INSTL_MODIFY_PATH""" }
        }
        if (-not $mode) {
            $interactive = [Environment]::UserInteractive -and -not [Console]::IsInputRedirected -and -not $env:CI
            if ($interactive) {
                Write-InstlLine "$($Instl.C.Green)$($Instl.G.Head)$($Instl.C.Reset)  Add $(Format-Tilde $missing[0]) to your user PATH?"
                Write-InstlNote "New terminals find $(Format-Code $Instl.FirstCommand) without the full path. This terminal is updated right away."
                $answer = Read-InstlAnswer "$(Format-Dim $Instl.G.Bar)  Add it? [Y/n]"
                $mode = if ($answer -match '^(n|no)$') { 'no' } else { 'yes' }
            } else {
                $mode = 'yes'
            }
        }

        if ($env:GITHUB_PATH) {
            # Add-Content writes the ANSI code page on Windows PowerShell 5.1; the
            # runner reads UTF-8.
            foreach ($dir in $missing) { [IO.File]::AppendAllText($env:GITHUB_PATH, "$dir`n") }
            Write-InstlStep 'PATH' "added to `$GITHUB_PATH $(Format-Dim '(later workflow steps)')"
        }

        if ($mode -eq 'no') {
            Write-InstlStep 'PATH' 'unchanged'
            Write-InstlNote "Run $(Format-Code "$(Join-Path $missing[0] $Instl.FirstCommand).exe") with its full path, or add the folder to PATH."
            return
        }
        # The answer may have taken a while, and another installer may have
        # changed the user PATH since the first read.
        $userPath = Get-InstlUserPath
        $entries = @($missing | Where-Object { -not (Test-InstlPathContains $userPath $_) } | ForEach-Object { Get-InstlPathEntry $_ })
        if ($entries.Count -gt 0) {
            Set-InstlUserPath ((@($userPath -split ';' | Where-Object { $_ }) + $entries) -join ';')
            $Instl.Changed = $true
        }
        foreach ($dir in $missing) { if (-not (Test-InstlPathContains $env:Path $dir)) { $env:Path = "$env:Path;$dir" } }
        Write-InstlStep 'PATH' "added $(Format-Tilde $missing[0]) $(Format-Dim "$($Instl.G.Dot) user PATH and this terminal")"
    }


    # Installs the release of $InstlOwner/$InstlRepo into $Instl.AppDir: look up,
    # download, verify, unpack, record. Returns the outcome; the caller reports it.
    # Result is current, installed or upgraded.
    function Install-InstlRelease([string]$HostArch, [bool]$Avx2) {
        if ($InstlMatch -and $InstlMatch -cnotmatch '^[A-Za-z0-9._+,-]+\z') {
            Stop-Instl "INSTL_MATCH is not a valid file match: $InstlMatch" @('Use letters, digits and . _ + -, with commas between terms.')
        }
        if ($InstlMatch) { Write-InstlDebug "match: $InstlMatch" }
        $release = Get-InstlRelease
        $tag = [string]$release.tag_name
        $choice = Select-InstlAsset $release $HostArch $Avx2
        if (-not $choice) {
            $names = @($release.assets | ForEach-Object { $_.name } | Select-Object -First 12) -join ' '
            if (-not $names) { Stop-Instl "Release $tag of $InstlOwner/$InstlRepo has no files attached" @('installer.dev installs prebuilt binaries from release assets.') }
            $repo = $InstlRepo.ToLowerInvariant()
            $fits = @($release.assets | Where-Object { Measure-InstlAsset $_.name $HostArch $Avx2 $repo } | ForEach-Object { $_.name } | Select-Object -First 12)
            if ($InstlMatch -and $fits.Count -gt 0) {
                Stop-Instl "No file in release $tag for windows/$HostArch matches ""$InstlMatch""" @("Files that fit: $($fits -join ' ')", 'Every comma-separated term has to appear in the file name.')
            }
            Stop-Instl "No file in release $tag fits windows/$HostArch" @("Published files: $names", "How installer.dev picks files: $(Format-Em "$InstlOrigin/docs/maintainers")")
        }
        $asset = $choice.Asset
        $pinned = $InstlVersion -and $InstlVersion -ne 'latest'
        $pinnedNote = if ($pinned) { ' ' + (Format-Dim 'pinned') } else { '' }
        Write-InstlStep 'Release' "$(Format-Em $tag)$pinnedNote $(Format-Dim "$($Instl.G.Dot) windows/$HostArch")"
        if ($choice.Note -eq 'emulation' -and -not $Instl.Quiet) { Write-InstlNote 'No native ARM64 build; the x64 build runs under emulation' }
        if ($asset.name -match '[\\/]' -or $asset.name -eq '.' -or $asset.name -eq '..') {
            Stop-Instl "Unexpected file name in release ${tag}: $($asset.name)"
        }
        if (-not (Test-InstlGitHubUrl $asset.browser_download_url)) {
            Stop-Instl "Unexpected download URL for $($asset.name): $($asset.browser_download_url)"
        }
        if ($choice.Sums -and -not (Test-InstlGitHubUrl $choice.Sums.browser_download_url)) {
            Stop-Instl "Unexpected download URL for $($choice.Sums.name): $($choice.Sums.browser_download_url)"
        }

        $installed = Get-InstlReceipt 'version'
        $previous = if ($installed.Count -gt 0) { $installed[0] } else { '' }
        $installedAsset = Get-InstlReceipt 'asset'
        $installedMatch = Get-InstlReceipt 'match'
        $sameMatch = $(if ($installedMatch.Count -gt 0) { $installedMatch[0] } else { '' }) -ceq $InstlMatch
        $receiptPaths = Get-InstlReceipt 'path'
        $commandNames = Get-InstlReceipt 'command'
        # The install is whole when every command is still in one of its folders.
        $intact = $receiptPaths.Count -gt 0 -and $commandNames.Count -gt 0
        foreach ($name in $commandNames) {
            if (@($receiptPaths | Where-Object { Test-Path -LiteralPath (Join-Path $_ "$name.exe") }).Count -eq 0) { $intact = $false }
        }
        if ($env:INSTL_FORCE -ne '1' -and $previous -eq $tag -and
            $installedAsset.Count -gt 0 -and $installedAsset[0] -eq $asset.name -and $sameMatch -and $intact) {
            return @{ Result = 'current'; Tag = $tag; Previous = $previous; Dirs = $receiptPaths; FirstCommand = $commandNames[0] }
        }

        # INSTL_HOME may point at a folder with other content. Only a folder with
        # a receipt is an install.
        if ((Test-Path -LiteralPath $Instl.AppDir) -and -not (Test-Path -LiteralPath $Instl.Receipt) -and
            @(Get-ChildItem -LiteralPath $Instl.AppDir -Force).Count -gt 0) {
            if ($env:INSTL_FORCE -eq '1') {
                Write-InstlWarn "Replacing $(Format-Tilde $Instl.AppDir), which holds no install receipt"
            } else {
                Stop-Instl "$(Format-Tilde $Instl.AppDir) already exists" @(
                    'Not replaced because it holds no install receipt, so installer.dev did not put it there.',
                    'Move it away, or run again with $env:INSTL_FORCE = ''1'' to replace it.')
            }
        }

        Write-InstlWait "Downloading $($asset.name)"
        $download = Join-Path $Instl.Temp "asset.$($choice.Format)"
        Invoke-InstlDownload $asset.browser_download_url $download
        # A length that differs from the release means the transfer was cut short.
        $received = (Get-Item -LiteralPath $download).Length
        if ($received -ne [long]$asset.size) {
            Stop-Instl "The download of $($asset.name) is incomplete" @("received $received of $($asset.size) bytes", 'Run the command again.')
        }
        Write-InstlStep 'Downloaded' "$($asset.name) $(Format-Dim "$($Instl.G.Dot) $(Format-Size ([long]$asset.size))")"

        $verifiedBy = Test-InstlChecksum $download $choice
        if ($verifiedBy) {
            Write-InstlStep 'Verified' "sha256 $(Format-Dim "$($Instl.G.Dot) $verifiedBy")"
        } elseif ($env:INSTL_REQUIRE_CHECKSUM -eq '1') {
            Stop-Instl "Could not verify $($asset.name)" @("Reason: $($Instl.UnverifiedReason).", 'INSTL_REQUIRE_CHECKSUM=1 requires a verified download.')
        } else {
            Write-InstlWarn "Not verified: $($Instl.UnverifiedReason)"
        }

        $payload = Expand-InstlAsset $download $choice.Format $asset.name
        $commands = Get-InstlCommands $payload
        if ($commands.Count -eq 0) { Stop-Instl "$($asset.name) contains no .exe file" @('installer.dev adds the folder holding the release''s executables to PATH.') }
        # Rename platform-suffixed executables to their command name.
        foreach ($command in $commands) {
            $file = Join-Path $payload $command.File
            $wanted = "$($command.Name).exe"
            if ((Split-Path -Leaf $file) -ne $wanted) {
                Rename-Item -LiteralPath $file -NewName $wanted
                $command.File = Join-Path (Split-Path -Parent $command.File) $wanted
            }
        }
        Write-InstlDebug ("commands: " + (($commands | ForEach-Object { $_.File }) -join ' '))

        $dirs = @($commands | ForEach-Object {
                $sub = Split-Path -Parent $_.File
                if ($sub) { Join-Path $Instl.AppDir $sub } else { $Instl.AppDir }
            } | Select-Object -Unique)
        $receiptLines = @(
            "source=$InstlOrigin/$InstlOwner/$InstlRepo",
            "version=$tag",
            "asset=$($asset.name)",
            "installed=$([DateTime]::UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'"))"
        ) + @($dirs | ForEach-Object { "path=$_" }) + @(if ($pinned) { 'pinned=true' }) + @(if ($InstlMatch) { "match=$InstlMatch" }) + @($commands | ForEach-Object { "command=$($_.Name)" })

        # The payload gets its receipt in a staging folder on the drive of the
        # instl folder, so the swap is two renames and the install folder always
        # holds a whole install. Windows refuses to rename a folder while a
        # program in it runs, which leaves the previous install untouched.
        New-Item -ItemType Directory -Path (Split-Path -Parent $Instl.AppDir) -Force | Out-Null
        $staging = Join-Path $Instl.Home (Join-Path '.staging' ([Guid]::NewGuid().ToString('N')))
        $next = Join-Path $staging 'new'
        $old = Join-Path $staging 'old'
        $keepStaging = $false
        try {
            New-Item -ItemType Directory -Path $staging -Force | Out-Null
            Move-InstlFolder $payload $next
            [IO.File]::WriteAllLines((Join-Path $next '.instl-receipt'), [string[]]$receiptLines)
            if (Test-Path -LiteralPath $Instl.AppDir) {
                try {
                    [IO.Directory]::Move($Instl.AppDir, $old)
                } catch {
                    Stop-Instl "Could not replace $(Format-Tilde $Instl.AppDir)" @('A program from the previous install is probably still running. Close it and run the command again.')
                }
            }
            try {
                [IO.Directory]::Move($next, $Instl.AppDir)
            } catch {
                $reason = $_.Exception.Message
                if (Test-Path -LiteralPath $old) {
                    try {
                        [IO.Directory]::Move($old, $Instl.AppDir)
                    } catch {
                        $keepStaging = $true
                        $Instl.Changed = $true
                        Stop-Instl "Could not move the new files into $(Format-Tilde $Instl.AppDir)" @($reason, "The previous install is in $(Format-Tilde $old)")
                    }
                }
                Stop-Instl "Could not move the new files into $(Format-Tilde $Instl.AppDir)" @($reason)
            }
            $Instl.Changed = $true
        } finally {
            if (-not $keepStaging) {
                Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue
                $stagingRoot = Split-Path -Parent $staging
                if ((Test-Path -LiteralPath $stagingRoot) -and @(Get-ChildItem -LiteralPath $stagingRoot -Force).Count -eq 0) {
                    Remove-Item -LiteralPath $stagingRoot -Force -ErrorAction SilentlyContinue
                }
            }
        }

        return @{
            Result = $(if ($previous -and $previous -ne $tag) { 'upgraded' } else { 'installed' })
            Tag = $tag; Previous = $previous; Dirs = $dirs; Commands = $commands; FirstCommand = $commands[0].Name
        }
    }

    # Moves a folder. A rename cannot cross drives, so the folder is copied when
    # the destination is on another one.
    function Move-InstlFolder([string]$Source, [string]$Destination) {
        try {
            [IO.Directory]::Move($Source, $Destination)
        } catch [IO.IOException] {
            Copy-Item -LiteralPath $Source -Destination $Destination -Recurse -Force
        }
    }

    # Creates the temporary folder for one install in $Instl.Temp.
    function New-InstlTemp {
        $Instl.Temp = Join-Path ([IO.Path]::GetTempPath()) ("instl-" + [Guid]::NewGuid().ToString('N'))
        New-Item -ItemType Directory -Path $Instl.Temp | Out-Null
    }

    # Windows PowerShell 5.1 still defaults to TLS 1.0 on some systems.
    function Initialize-InstlNetwork {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    }

    # Update flow: finds every install under $Instl.Home by its receipt and
    # installs the latest release of each. A failure stops only that install.
    # Pinned installs keep their version, and every install keeps its file match.

    # The owner/repo a receipt came from, with its original case, from the
    # source line ("source=https://installer.dev/Owner/Repo").
    function Get-InstlReceiptRepo([string]$Dir) {
        $Instl.Receipt = Join-Path $Dir '.instl-receipt'
        $source = Get-InstlReceipt 'source'
        if ($source.Count -gt 0) {
            $parts = @($source[0].TrimEnd('/') -split '/')
            if ($parts.Count -ge 2 -and $parts[-2] -and $parts[-1]) { return "$($parts[-2])/$($parts[-1])" }
        }
        return $Dir.Substring($Instl.Home.Length).Trim('\').Replace('\', '/')
    }

    function Write-InstlResult([string]$Glyph, [string]$Text) {
        Write-InstlLine "$Glyph  $($Instl.Scope)$Text"
    }

    # Joins the non-zero counts: "2 updated, 1 up to date".
    function Format-InstlSummary([int]$Updated, [int]$Current, [int]$Pinned, [int]$Failed) {
        $parts = @()
        if ($Updated) { $parts += "$Updated updated" }
        if ($Current) { $parts += "$Current up to date" }
        if ($Pinned) { $parts += "$Pinned pinned" }
        if ($Failed) { $parts += "$Failed failed" }
        return $parts -join ', '
    }

    function Invoke-Instl {
        # Windows PowerShell 5.1 downloads far slower while it draws a progress bar.
        $ProgressPreference = 'SilentlyContinue'
        Initialize-InstlNetwork
        Initialize-InstlUi
        Write-InstlHeader "$(Format-Code 'update') $(Format-Dim 'every install')"
        $hostArch = Get-InstlArch
        $avx2 = Test-InstlAvx2
        Write-InstlDebug "PowerShell $($PSVersionTable.PSVersion) arch=$hostArch avx2=$avx2"
        Resolve-InstlHome

        $installs = @()
        if (Test-Path -LiteralPath $Instl.Home) {
            foreach ($ownerDir in @(Get-ChildItem -LiteralPath $Instl.Home -Directory | Sort-Object Name)) {
                foreach ($repoDir in @(Get-ChildItem -LiteralPath $ownerDir.FullName -Directory | Sort-Object Name)) {
                    if (Test-Path -LiteralPath (Join-Path $repoDir.FullName '.instl-receipt')) {
                        $installs += @{ Dir = $repoDir.FullName; Repo = (Get-InstlReceiptRepo $repoDir.FullName) }
                    }
                }
            }
        }
        if ($installs.Count -eq 0) {
            Write-InstlEnd "Nothing to update, $(Format-Tilde $Instl.Home) holds no installs"
            return
        }
        $noun = if ($installs.Count -eq 1) { 'install' } else { 'installs' }
        Write-InstlStep 'Found' "$($installs.Count) $noun $(Format-Dim "in $(Format-Tilde $Instl.Home)")"
        Write-InstlBar

        $width = ($installs | ForEach-Object { $_.Repo.Length } | Measure-Object -Maximum).Maximum
        $step = "$($Instl.C.Green)$($Instl.G.Step)$($Instl.C.Reset)"
        $updated = 0; $current = 0; $pinnedCount = 0; $failed = 0
        $Instl.Quiet = $true
        $Instl.Batch = $true
        foreach ($install in $installs) {
            $Instl.Scope = $install.Repo.PadRight($width) + '  '
            $Instl.AppDir = $install.Dir
            $Instl.Receipt = Join-Path $install.Dir '.instl-receipt'
            $pinned = Get-InstlReceipt 'pinned'
            if ($pinned.Count -gt 0 -and $pinned[0] -eq 'true') {
                $version = Get-InstlReceipt 'version'
                $versionText = if ($version.Count -gt 0) { $version[0] } else { '' }
                Write-InstlResult "$($Instl.C.Dim)$($Instl.G.Step)$($Instl.C.Reset)" (Format-Dim "$versionText $($Instl.G.Dot) pinned")
                $pinnedCount++
                continue
            }

            # The release lookup and the receipt read these for the current install.
            $InstlOwner, $InstlRepo = $install.Repo -split '/', 2
            $InstlSlug = $install.Repo.ToLowerInvariant()
            $InstlVersion = ''
            # Every install keeps the file match it was installed with.
            $match = Get-InstlReceipt 'match'
            $InstlMatch = if ($match.Count -gt 0) { $match[0] } else { '' }
            $Instl.Changed = $false
            New-InstlTemp
            try {
                # The name goes into the API path. A receipt without a usable
                # source line leaves the folder name, which can be anything.
                if ($install.Repo -notmatch '^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+\z') { Stop-Instl "Not a GitHub repository: $($install.Repo)" }
                $outcome = Install-InstlRelease $hostArch $avx2
                switch ($outcome.Result) {
                    'current' { Write-InstlResult $step (Format-Dim "$($outcome.Tag) $($Instl.G.Dot) up to date"); $current++ }
                    'upgraded' { Write-InstlResult $step "$($outcome.Previous) $($Instl.G.Arrow) $(Format-Em $outcome.Tag)"; $updated++ }
                    default { Write-InstlResult $step "$(Format-Em $outcome.Tag) $(Format-Dim "$($Instl.G.Dot) reinstalled")"; $updated++ }
                }
            } catch [System.OperationCanceledException] {
                # Stop-Instl already printed the error.
                $failed++
            } catch {
                Write-InstlLine "$($Instl.C.Red)$($Instl.G.Error)$($Instl.C.Reset)  $($Instl.Scope)$(Format-Code $_.Exception.Message)"
                $failed++
            } finally {
                Step-InstlSettle
                Remove-Item -LiteralPath $Instl.Temp -Recurse -Force -ErrorAction SilentlyContinue
            }
        }
        $Instl.Scope = ''
        $Instl.Quiet = $false
        $Instl.Batch = $false

        Write-InstlBar
        $summary = Format-InstlSummary $updated $current $pinnedCount $failed
        if ($failed -gt 0) {
            Write-InstlEnd "$($Instl.C.Red)$summary$($Instl.C.Reset)"
            throw [System.OperationCanceledException]::new("installer.dev: $failed of $($installs.Count) updates failed")
        }
        Write-InstlEnd "Done. $summary"
    }

    Invoke-Instl
}
