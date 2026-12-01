param([switch]$ClipboardFallback, [switch]$WaitForShortcut)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class GenieForeground {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
}
"@
if ($WaitForShortcut) {
  $request = [Console]::ReadLine()
  if ($null -eq $request) { exit }
  $ClipboardFallback = $request -eq 'clipboard'
}
$foreground = [GenieForeground]::GetForegroundWindow().ToInt64()
$shell = New-Object -ComObject Shell.Application
$paths = @()
foreach ($window in $shell.Windows()) {
  if ($window.HWND -eq $foreground) { $paths = @($window.Document.SelectedItems() | ForEach-Object { $_.Path }); break }
}
if ($paths.Count -eq 0 -and $ClipboardFallback) {
  Add-Type -AssemblyName System.Windows.Forms
  $saved = [Windows.Forms.Clipboard]::GetDataObject()
  try {
    $deadline = [DateTime]::UtcNow.AddMilliseconds(1500)
    while (([GenieForeground]::GetAsyncKeyState(17) -lt 0 -or [GenieForeground]::GetAsyncKeyState(18) -lt 0 -or [GenieForeground]::GetAsyncKeyState(16) -lt 0) -and [DateTime]::UtcNow -lt $deadline) { Start-Sleep -Milliseconds 30 }
    if ([DateTime]::UtcNow -ge $deadline) { throw 'Release the shortcut keys and try again.' }
    if ([GenieForeground]::GetForegroundWindow().ToInt64() -ne $foreground) { throw 'Foreground window changed.' }
    [Windows.Forms.Clipboard]::Clear()
    [Windows.Forms.SendKeys]::SendWait('^c')
    Start-Sleep -Milliseconds 180
    if ([Windows.Forms.Clipboard]::ContainsFileDropList()) { $paths = @([Windows.Forms.Clipboard]::GetFileDropList()) }
  } finally { if ($null -ne $saved) { [Windows.Forms.Clipboard]::SetDataObject($saved, $true) } else { [Windows.Forms.Clipboard]::Clear() } }
}
ConvertTo-Json -InputObject @($paths) -Compress
