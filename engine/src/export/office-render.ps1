param(
    [Parameter(Mandatory)][string]$Directory,
    [Parameter(Mandatory)][int]$Width,
    [Parameter(Mandatory)][int]$Height,
    [Parameter(Mandatory)][int]$ExpectedPages
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$sourcePath = [IO.Path]::Combine($Directory, 'source.pptx')
$cancelPath = [IO.Path]::Combine($Directory, 'cancel')
$app = $presentations = $document = $slides = $null

function Assert-RenderActive {
    if ([IO.File]::Exists($cancelPath)) { throw 'Cancelled' }
}

function Release-OfficeObject($Object) {
    if ($null -ne $Object -and [Runtime.InteropServices.Marshal]::IsComObject($Object)) {
        [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($Object)
    }
}

# PowerPoint can attach to an existing instance. Serialize the application-wide
# security setting, restore it immediately after Open, and never call Quit.
$gate = [Threading.Mutex]::new($false,'Local\ZuvoPptxRenderOpen')
$held = $false
try {
    try {
        while (!$held) {
            Assert-RenderActive
            try { $held = $gate.WaitOne(200) }
            catch [Threading.AbandonedMutexException] { $held = $true }
        }
        $app = New-Object -ComObject PowerPoint.Application
        $presentations = $app.Presentations
        Assert-RenderActive
        $previous = $app.AutomationSecurity
        try {
            $app.AutomationSecurity = 3 # msoAutomationSecurityForceDisable
            # ReadOnly = true, Untitled = false, WithWindow = false.
            $document = $presentations.Open($sourcePath, -1, 0, 0)
        } finally {
            $app.AutomationSecurity = $previous
        }
    } finally {
        if ($held) { $gate.ReleaseMutex() }
        $gate.Dispose()
    }
    $slides = $document.Slides
    if ($slides.Count -ne $ExpectedPages) { throw 'Slide count changed while opening the presentation.' }
    for ($number=1; $number -le $ExpectedPages; $number++) {
        Assert-RenderActive
        $slide = $slides.Item($number)
        try {
            $file = [IO.Path]::Combine($Directory, ('slide-{0:d4}.png' -f $number))
            $slide.Export($file, 'PNG', $Width, $Height)
        } finally {
            Release-OfficeObject $slide
        }
    }
} finally {
    try {
        Release-OfficeObject $slides
        if ($null -ne $document) { $document.Close() }
    } finally {
        Release-OfficeObject $document
        Release-OfficeObject $presentations
        Release-OfficeObject $app
    }
}
