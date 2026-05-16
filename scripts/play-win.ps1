# claude-code-ding — Windows playback helper.
# Uses MCI (winmm.dll) via P/Invoke. MCI gives us reliable WAV playback with
# proper volume control (0–1000) and blocks until the sound finishes, all
# without WPF/Dispatcher quirks that break System.Windows.Media.MediaPlayer
# inside PowerShell -Command.

param(
    [Parameter(Mandatory = $true)][string]$Path,
    [int]$Volume = 500
)

$ErrorActionPreference = 'Stop'

Add-Type -Namespace WinMM -Name MCI -MemberDefinition @'
[DllImport("winmm.dll", CharSet = CharSet.Auto)]
public static extern int mciSendString(string cmd, System.Text.StringBuilder buf, int sz, System.IntPtr h);
'@

$sb = New-Object System.Text.StringBuilder 256

try {
    [WinMM.MCI]::mciSendString("open `"$Path`" type waveaudio alias dingsnd", $sb, 256, [IntPtr]::Zero) | Out-Null
    [WinMM.MCI]::mciSendString("setaudio dingsnd volume to $Volume", $sb, 256, [IntPtr]::Zero) | Out-Null
    [WinMM.MCI]::mciSendString("play dingsnd wait", $sb, 256, [IntPtr]::Zero) | Out-Null
} finally {
    [WinMM.MCI]::mciSendString("close dingsnd", $sb, 256, [IntPtr]::Zero) | Out-Null
}
