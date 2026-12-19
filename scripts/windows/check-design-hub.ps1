param([Parameter(Mandatory=$true)][string]$Source,[Parameter(Mandatory=$true)][string]$OutputDir)
$ErrorActionPreference="Stop"
$srcFile=(Resolve-Path -LiteralPath $Source).Path
$dir=[IO.Path]::GetFullPath($OutputDir)
[IO.Directory]::CreateDirectory($dir)|Out-Null
$copy=Join-Path $dir 'office-edit.pptx'
if(Test-Path -LiteralPath $copy){throw 'Use a new output directory to keep existing results.'}
$before=(Get-FileHash -LiteralPath $srcFile).Hash
Copy-Item -LiteralPath $srcFile -Destination $copy
$pp=$null;$doc=$null;$show=$null;$second=$null
try{
 $pp=New-Object -ComObject PowerPoint.Application
 $doc=$pp.Presentations.Open($copy,0,0,0)
 if($doc.Slides.Count -ne 3){throw 'Expected the three slides from the Studio integration test.'}
 $pages=for($i=1;$i -le $doc.Slides.Count;$i++){
  $s=$doc.Slides.Item($i)
  $s.Export((Join-Path $dir "slide-$i.png"),"PNG",1280,720)
  $seq=$s.TimeLine.MainSequence
  $nameList=@()
  for($j=1;$j -le $seq.Count;$j++){$nameList+=$seq.Item($j).Shape.Name}
  [pscustomobject]@{page=$i;objects=$s.Shapes.Count;effects=$seq.Count;targets=$nameList;transition=$s.SlideShowTransition.EntryEffect;seconds=$s.SlideShowTransition.Duration}
 }
 $s=$doc.Slides.Item(1);$found=$false
 foreach($shape in $s.Shapes){
  if($shape.HasTextFrame -eq -1 -and $shape.TextFrame.HasText -eq -1 -and $shape.TextFrame.TextRange.Text -eq '冬日来信'){
    $shape.TextFrame.TextRange.Text='云端来信';$found=$true
  }
 }
 if(!$found){throw 'Original editable title not found'}
 $doc.Save()
 $doc.Close()
 $doc=$null
 $second=$pp.Presentations.Open($copy,-1,0,0)
 $verified=$false
 foreach($shape in $second.Slides.Item(1).Shapes){
   if($shape.HasTextFrame -eq -1 -and $shape.TextFrame.HasText -eq -1 -and $shape.TextFrame.TextRange.Text -eq '云端来信'){$verified=$true}
 }
 if(!$verified){throw 'Change did not survive PowerPoint save'}
 $run=$second.SlideShowSettings
 $run.ShowType=2
 $run.ShowWithAnimation=-1
 $run.LoopUntilStopped=0
 $run.AdvanceMode=1
 $show=$run.Run()
 $visited=@();$states=@()
 Start-Sleep -Milliseconds 750
 foreach($index in 1,2,3){
    if($index -gt 1){$show.View.GotoSlide($index,-1)}
    Start-Sleep -Milliseconds 2200
    $visited+=$show.View.Slide.SlideIndex
    $states+=$show.View.State
 }
 $show.View.Exit()
 $show=$null
 if(($visited -join ',') -ne '1,2,3'){throw 'Unexpected playback sequence'}
 $report=[pscustomobject]@{powerpoint=$pp.Version;pages=$pages;played=$visited;states=$states;editReopened=$verified;sourceUnchanged=((Get-FileHash -LiteralPath $srcFile).Hash -eq $before)}
 $report|ConvertTo-Json -Depth 5|Set-Content -LiteralPath (Join-Path $dir 'office.json') -Encoding UTF8
 $report|ConvertTo-Json -Compress -Depth 5
} finally {
 if($null -ne $show){try{$show.View.Exit()}catch{}}
 if($null -ne $doc){$doc.Saved=-1;$doc.Close()}
 # Ending a windowed show can close the hidden presentation automatically.
 if($null -ne $second){
   foreach($opened in $pp.Presentations){
     if($opened.FullName -eq $copy){$opened.Close();break}
   }
 }
 if($null -ne $pp){[void][Runtime.InteropServices.Marshal]::ReleaseComObject($pp)}
}
