[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [ValidateNotNullOrEmpty()]
    [string]$Step,

    [Parameter(Mandatory)]
    [ValidateNotNullOrEmpty()]
    [string]$Task,

    [Parameter(Mandatory)]
    [ValidateSet('Success', 'Failure', 'Partial')]
    [string]$Status
)

$ErrorActionPreference = 'Stop'

switch ($Status) {
    'Success' {
        $sound = [System.Media.SystemSounds]::Asterisk
        $outcome = 'completed successfully.'
    }
    'Failure' {
        $sound = [System.Media.SystemSounds]::Hand
        $outcome = 'failed to complete.'
    }
    'Partial' {
        $sound = [System.Media.SystemSounds]::Exclamation
        $outcome = 'partially completed. Required checks are blocked or deferred.'
    }
}

Add-Type -AssemblyName System.Speech
$voice = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $voice.SetOutputToDefaultAudioDevice()
    $sound.Play()
    Start-Sleep -Milliseconds 450
    $message = "Civic Connect, Step $Step, $Task $outcome"
    $voice.Speak($message)
    Write-Output $message
} finally {
    $voice.Dispose()
}
