# StarkTV video host: a borderless native window that VLC draws into, kept over the player area by StarkTV.
# stdin commands:  bounds x y w h  |  show  |  hide  |  exit        stdout:  HWND <handle>  |  click  |  dblclick
param([Int64]$Owner = 0)
$ErrorActionPreference = 'Stop'
Add-Type -Name Win -Namespace StarkTV -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
[StructLayout(LayoutKind.Sequential)] public struct PT { public int X; public int Y; }
[DllImport("user32.dll")] public static extern bool GetCursorPos(out PT p);
[DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(PT p);
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint flags);
'@
[void][StarkTV.Win]::SetProcessDPIAware()
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$f = New-Object System.Windows.Forms.Form
$f.FormBorderStyle = 'None'
$f.ShowInTaskbar = $false
$f.BackColor = [System.Drawing.Color]::Black
$f.StartPosition = 'Manual'
$f.Text = 'StarkTV video'
$f.SetBounds(-32000, -32000, 320, 180)

$panel = New-Object System.Windows.Forms.Panel
$panel.Dock = 'Fill'
$panel.BackColor = [System.Drawing.Color]::Black
$f.Controls.Add($panel)

# PowerShell names ignore case, so this can't be called $owner: that's the [Int64] $Owner above
$ownerWin = New-Object System.Windows.Forms.NativeWindow
if ($Owner -ne 0) { $ownerWin.AssignHandle([IntPtr]$Owner) }
$f.Show($ownerWin)

$out = [Console]::Out
$out.WriteLine('HWND ' + $panel.Handle.ToInt64()); $out.Flush()
$f.Add_Activated({ $out.WriteLine('activated'); $out.Flush() })

# VLC draws in its own window inside ours and swallows the mouse, so watch the left button directly:
# a press and release over the picture = 'click', two within 400 ms = 'dblclick'
$script:down = $false; $script:onUs = $false; $script:pending = $false; $script:lastUp = [datetime]::MinValue
function Test-Clicks {
  $isDown = ([StarkTV.Win]::GetAsyncKeyState(1) -band 0x8000) -ne 0
  if ($isDown -and -not $script:down) {
    $pt = New-Object StarkTV.Win+PT; [void][StarkTV.Win]::GetCursorPos([ref]$pt)
    $script:onUs = $script:shown -and ([StarkTV.Win]::GetAncestor([StarkTV.Win]::WindowFromPoint($pt), 2) -eq $f.Handle)
  }
  if (-not $isDown -and $script:down -and $script:onUs) {
    $now = Get-Date
    if ($script:pending -and ($now - $script:lastUp).TotalMilliseconds -lt 400) { $script:pending = $false; $out.WriteLine('dblclick'); $out.Flush() }
    else { $script:pending = $true; $script:lastUp = $now }
  }
  if ($script:pending -and ((Get-Date) - $script:lastUp).TotalMilliseconds -ge 400) { $script:pending = $false; $out.WriteLine('click'); $out.Flush() }
  $script:down = $isDown
}

$script:shown = $false
$script:rect = @(-32000, -32000, 320, 180)
$reader = New-Object System.IO.StreamReader([Console]::OpenStandardInput())
$script:task = $reader.ReadLineAsync()
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 25
$timer.Add_Tick({
  while ($script:task.IsCompleted) {
    $line = $script:task.Result
    if ($null -eq $line) { $f.Close(); return }
    $p = $line.Trim().Split(' ')
    switch ($p[0]) {
      'bounds' { $script:rect = @([int]$p[1], [int]$p[2], [int]$p[3], [int]$p[4]); if ($script:shown) { $f.SetBounds($script:rect[0], $script:rect[1], $script:rect[2], $script:rect[3]) } }
      'show'   { $script:shown = $true;  $f.SetBounds($script:rect[0], $script:rect[1], $script:rect[2], $script:rect[3]) }
      'hide'   { $script:shown = $false; $f.SetBounds(-32000, -32000, $script:rect[2], $script:rect[3]) }
      'exit'   { $f.Close(); return }
    }
    $script:task = $reader.ReadLineAsync()
  }
  Test-Clicks
})
$timer.Start()
[System.Windows.Forms.Application]::Run($f)
