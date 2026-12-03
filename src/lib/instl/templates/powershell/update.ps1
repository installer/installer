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
