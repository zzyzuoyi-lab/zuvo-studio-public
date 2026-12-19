# Run with PowerShell 7 against a freshly extracted Windows portable package.
# Creates an empty test project only. Never starts login, inference or an edit.
param([Parameter(Mandatory=$true)][string]$Folder, [int]$TimeoutSeconds=150)
$ErrorActionPreference='Stop'
$root=(Resolve-Path -LiteralPath $Folder).Path
$homePath=Join-Path $root 'Workspace'
$window=Join-Path $root 'runtime\Zuvo Studio.exe'
$launcher=Join-Path $root 'Start Zuvo Studio.cmd'
if(!(Test-Path -LiteralPath $launcher) -or !(Test-Path -LiteralPath $window)){throw 'Missing portable launcher or window component'}
if(Test-Path -LiteralPath $homePath){throw 'Use a fresh extracted test folder without a Workspace'}
$infoPath=Join-Path $homePath '.zppt\server.json'
$timer=[Diagnostics.Stopwatch]::StartNew()
$instance=$null
& $launcher
if ($LASTEXITCODE -ne 0){throw 'Node launcher failed'}
try {
    do {
        Start-Sleep -Milliseconds 300
        $instance=Get-Process -Name 'Zuvo Studio' -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $window -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
        if($timer.Elapsed.TotalSeconds -gt $TimeoutSeconds){throw 'Window did not start'}
    } until($instance -and (Test-Path -LiteralPath $infoPath))
    $info=Get-Content -LiteralPath $infoPath -Raw | ConvertFrom-Json
    if ($info.url -ne "http://127.0.0.1:$($info.port)" -or !$info.pid){throw 'Expected an active loopback service'}
    $health=Invoke-RestMethod -NoProxy -Uri ($info.url+'/api/health') -TimeoutSec 4
    if ($health.pid -ne $info.pid -or $health.instance -ne $info.instance){throw 'Wrong service'}
    $parent=(Get-CimInstance Win32_Process -Filter "ProcessId=$($instance.Id)").ParentProcessId
    if ($parent -ne $info.pid){throw 'Window was not launched by the workspace service'}
    $node=Get-Process -Id $parent
    $expected=(Get-FileHash -LiteralPath (Join-Path $root 'app\node.exe')).Hash
    if ($node.Name -ne 'node' -or (Get-FileHash -LiteralPath $node.Path).Hash -ne $expected){throw 'Unexpected Node runtime'}
    $headers=@{'x-zppt-token'=$info.token}
    $api=$info.url+'/api/projects'
    $null=Invoke-RestMethod -NoProxy -Method Post -Uri $api -Headers $headers -ContentType 'application/json' -Body '{"id":"launcher-check","title":"Launcher check"}'
    $api+='/launcher-check'
    $null=Invoke-RestMethod -NoProxy -Method Post -Uri ($api+'/codex-session') -Headers $headers -ContentType 'application/json' -Body '{"action":"connect"}'
    do {
        Start-Sleep -Milliseconds 500
        $snapshot=Invoke-RestMethod -NoProxy -Uri $api -Headers $headers -TimeoutSec 5
        $state=$snapshot.codex
        if($state.isolated -or $state.step -eq 'signin'){throw 'Unexpected profile or interactive login'}
        if($snapshot.jobs.Count -gt 0){throw 'Unexpected job'}
        if($state.phase -eq 'error'){throw "Connection failed ($($state.error))"}
        if($timer.Elapsed.TotalSeconds -gt $TimeoutSeconds){throw 'Connection timeout'}
    } until($state.phase -eq 'ready' -and $state.models.status -ne 'loading')
    if($state.models.items.Count -lt 1){throw 'Empty model catalog'}
    [pscustomobject]@{ Version=$info.version; Runtime=$node.Path; ServiceFirst=$true; Models=$state.models.items.Count; Seconds=[Math]::Round($timer.Elapsed.TotalSeconds,1) }
    $null=Invoke-RestMethod -NoProxy -Method Post -Uri ($api+'/codex-session') -Headers $headers -ContentType 'application/json' -Body '{"action":"disconnect"}'
} finally {
    if($instance -and !$instance.HasExited -and $instance.Path -eq $window){
        $null=$instance.CloseMainWindow()
        if(!$instance.WaitForExit(12000)){throw 'Test window did not close'}
    }
}
