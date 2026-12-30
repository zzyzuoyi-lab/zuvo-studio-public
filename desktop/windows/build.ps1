# Build with tools kept outside the checkout (see desktop/windows/README.md).
param([string]$OutputDir, [string]$ToolsDir, [switch]$StageOnly, [switch]$HubPilot, [string]$HubOrigin)
if($HubPilot -and !$StageOnly){throw "Pilot builds are portable only."}
$ErrorActionPreference='Stop'
if($HubOrigin -and (!$HubPilot -or $HubOrigin -cnotmatch '^https://[a-z0-9][a-z0-9.-]*[a-z0-9]$')){throw "HubOrigin requires -HubPilot and a lowercase HTTPS origin."}
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
if(!$ToolsDir){$ToolsDir=Join-Path (Split-Path $root -Parent) 'tools'}
if(!$OutputDir){$OutputDir=Join-Path (Split-Path $root -Parent) 'release'}
$dest=Join-Path $OutputDir 'payload'
if(Test-Path -LiteralPath $dest){throw 'Choose a new output folder. Packaging requires a clean staging directory.'}
$app=Join-Path $dest 'app'
$assets=Join-Path $OutputDir 'build'
New-Item -ItemType Directory -Force -Path $app,$assets | Out-Null
$web=Join-Path $ToolsDir 'webview'
$net=Join-Path $web 'lib\net462'
$node=(Get-Command node.exe).Source
$ver=& $node -p 'process.version'
$compiler=Join-Path $ToolsDir 'roslyn\tasks\net472\csc.exe'
foreach($f in @($node,$compiler,"$net\Microsoft.Web.WebView2.Core.dll","$net\Microsoft.Web.WebView2.WinForms.dll","$web\runtimes\win-x64\native\WebView2Loader.dll")){
  if((Get-AuthenticodeSignature -LiteralPath $f).Status -ne 'Valid'){throw "Check publisher signature on $f"}
}
$nsis=Join-Path $ToolsDir 'nsis\makensis.exe'
if((Get-FileHash -LiteralPath "$ToolsDir\nsis.7z").Hash -ne '9877DF902530F96357D13A7A31AE2B9DF67F48B11FFC9A1700A7C961574EC5FA'){throw 'NSIS archive mismatch'}
Add-Type -AssemblyName System.Drawing
$icon=Join-Path $assets 'zuvo.ico'
$ico=[System.IO.BinaryWriter]::new([IO.File]::Create($icon))
$sizes=@(16,24,32,48,64,128,256)
$ico.Write([uint16]0);$ico.Write([uint16]1);$ico.Write([uint16]$sizes.Length)
$payloads=@()
$pos=6+16*$sizes.Length
foreach($sz in $sizes){
  $bm=[System.Drawing.Bitmap]::new($sz,$sz)
  $g=[System.Drawing.Graphics]::FromImage($bm)
  $g.SmoothingMode=[System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.ScaleTransform($sz/128.0,$sz/128.0)
  $bg=[Drawing.Drawing2D.GraphicsPath]::new()
  $bg.AddArc(2,2,48,48,180,90);$bg.AddArc(78,2,48,48,270,90);$bg.AddArc(78,78,48,48,0,90);$bg.AddArc(2,78,48,48,90,90);$bg.CloseFigure()
  $ink=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(32,33,38))
  $gold=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,196,104))
  $g.FillPath($ink,$bg)
  $g.FillPolygon($gold,[Drawing.Point[]]@([Drawing.Point]::new(27,27),[Drawing.Point]::new(101,27),[Drawing.Point]::new(101,44),[Drawing.Point]::new(55,83),[Drawing.Point]::new(101,83),[Drawing.Point]::new(101,101),[Drawing.Point]::new(27,101),[Drawing.Point]::new(27,84),[Drawing.Point]::new(74,45),[Drawing.Point]::new(27,45)))
  $g.FillPolygon([Drawing.Brushes]::White,[Drawing.Point[]]@([Drawing.Point]::new(27,52),[Drawing.Point]::new(55,52),[Drawing.Point]::new(27,75)))
  $stream=[IO.MemoryStream]::new();$bm.Save($stream,[Drawing.Imaging.ImageFormat]::Png)
  $buf=$stream.ToArray();$payloads+=,$buf
  $ico.Write([byte]($sz%256));$ico.Write([byte]($sz%256));$ico.Write([uint16]0);$ico.Write([uint16]1);$ico.Write([uint16]32);$ico.Write([int32]$buf.Length);$ico.Write([int32]$pos)
  $pos+=$buf.Length
  $bm.Dispose();$g.Dispose();$bg.Dispose();$ink.Dispose();$gold.Dispose();$stream.Dispose()
}
foreach($buf in $payloads){$ico.Write([byte[]]$buf)}
$ico.Dispose()
& $compiler /nologo /target:winexe /optimize+ /platform:x64 /utf8output /codepage:65001 /out:"$dest\Zuvo Studio.exe" /win32icon:$icon /win32manifest:"$PSScriptRoot\studio.manifest" /r:System.Security.dll /r:"$net\Microsoft.Web.WebView2.Core.dll" /r:"$net\Microsoft.Web.WebView2.WinForms.dll" "$PSScriptRoot\App.cs"
if($LASTEXITCODE){throw 'Native shell compile failed'}
Copy-Item -LiteralPath "$net\Microsoft.Web.WebView2.Core.dll","$net\Microsoft.Web.WebView2.WinForms.dll","$web\runtimes\win-x64\native\WebView2Loader.dll" -Destination $dest -Force
Copy-Item -LiteralPath $node -Destination "$app\node.exe" -Force
Copy-Item -LiteralPath "$ToolsDir\nsis\COPYING" -Destination "$dest\LICENSE-NSIS.txt" -Force
Copy-Item -LiteralPath "$web\LICENSE.txt" -Destination "$dest\LICENSE-WebView2.txt" -Force
Copy-Item -LiteralPath "$web\NOTICE.txt" -Destination "$dest\NOTICE-WebView2.txt" -Force
Copy-Item -LiteralPath "$ToolsDir\node-$ver-LICENSE.txt" -Destination "$dest\LICENSE-Node.txt" -Force
foreach($name in 'src','studio','previews','skills','node_modules','bin','package.json','package-lock.json','LICENSE','THIRD_PARTY_NOTICES.md','desktop/windows/host.mjs','desktop/windows/launch.mjs','desktop/windows/carry-showcase.mjs','docs/learning/ppt-tutorials/reproduction/manifest.json'){
  $from=Join-Path $root $name
  if(!(Test-Path -LiteralPath $from)){throw "Missing $name"}
  $to=Join-Path $app $name
  New-Item -ItemType Directory -Path (Split-Path $to -Parent) -Force | Out-Null
  if(Test-Path -LiteralPath $from -PathType Container){
    & $node -e "require('node:fs').cpSync(require('node:fs').realpathSync(process.argv[1]),process.argv[2],{recursive:true,filter:p=>!['.zppt','.git','projects','.env','__pycache__','three','.bin'].includes(require('node:path').basename(p))})" $from $to
    if($LASTEXITCODE){throw "Failed to stage $name"}
  }else{Copy-Item -LiteralPath $from -Destination $to -Force}
}
Copy-Item -LiteralPath "$PSScriptRoot\Start Zuvo Studio.cmd" -Destination $dest -Force
& "$PSScriptRoot\build-player.ps1" -OutputDir "$app\desktop\windows\player" -ToolsDir $ToolsDir
if($StageOnly){
  # Keep one public launch path in portable archives. Workspace stays at the root.
  $runtime=Join-Path $dest 'runtime'
  New-Item -ItemType Directory -Path $runtime -Force | Out-Null
  foreach($name in 'Zuvo Studio.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','WebView2Loader.dll'){
    Move-Item -LiteralPath (Join-Path $dest $name) -Destination $runtime
  }
  New-Item -ItemType File -Path "$runtime\portable.host" | Out-Null
  if($HubPilot){New-Item -ItemType File -Path "$runtime\hub-pilot.host" | Out-Null}
  if($HubOrigin){[IO.File]::WriteAllText("$runtime\hub-origin.txt",$HubOrigin,[Text.Encoding]::ASCII)}
  return
}
$entries=Get-ChildItem -LiteralPath $dest -Force -Recurse
$files=foreach($item in ($entries|Sort-Object { $_.FullName.Length } -Descending)){
  $rel=$item.FullName.Substring($dest.Length+1)
  if($rel -match '(^|\\)(\.zppt|projects|Workspace|\.env)(\\|$)' -or $item.LinkType){throw "Non-distributable file $rel"}
  $verb=if($item.PSIsContainer){'RMDir'}else{'Delete'}
  $verb+' "$INSTDIR\'+$rel.Replace('$','$$')+'"'
}
[IO.File]::WriteAllLines("$assets\uninstall-files.nsh",[string[]]$files,[Text.UTF8Encoding]::new($true))
# Test every file Setup will replace, including locked licenses.
$checks=foreach($line in $files){
  if($line.StartsWith('Delete ')){ 'StrCpy $2 '+$line.Substring(7); 'Call CheckExistingFile' }
}
foreach($leaf in 'ZuvoInstall.ini','Uninstall.exe','Start Zuvo Studio.lnk'){
  $checks+='StrCpy $2 "$INSTDIR\'+$leaf+'"'
  $checks+='Call CheckExistingFile'
}
[IO.File]::WriteAllLines("$assets\check-files.nsh",[string[]]$checks,[Text.UTF8Encoding]::new($true))
$exe=Join-Path $OutputDir 'Zuvo-Studio-1.3.9-Setup-x64.exe'
& $nsis /INPUTCHARSET UTF8 /V2 "/DPAYLOAD=$dest" "/DASSETS=$assets" "/DOUTPUT=$exe" "$PSScriptRoot\installer.nsi"
if($LASTEXITCODE){throw 'NSIS build failed'}
Get-FileHash -LiteralPath $exe
