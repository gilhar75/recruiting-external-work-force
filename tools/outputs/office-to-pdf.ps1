# Converts .docx / .xlsx files to PDF using Microsoft Word / Excel COM automation (ExportAsFixedFormat).
# Input: -ListFile = JSON file (UTF-8) with an array of { "src": "...", "dst": "..." }.
# Output: one JSON line per file on stdout: { "src", "dst", "ok", "error" }.
param([Parameter(Mandatory = $true)][string]$ListFile)
$ErrorActionPreference = 'Stop'
$items = Get-Content -LiteralPath $ListFile -Raw -Encoding UTF8 | ConvertFrom-Json
if ($items -isnot [System.Array]) { $items = @($items) }
$word = $null; $excel = $null
try {
  foreach ($it in $items) {
    $res = [ordered]@{ src = $it.src; dst = $it.dst; ok = $false; error = '' }
    try {
      $ext = [System.IO.Path]::GetExtension($it.src).ToLower()
      if ($ext -eq '.docx') {
        if (-not $word) { $word = New-Object -ComObject Word.Application; $word.Visible = $false; $word.DisplayAlerts = 0 }
        # Open(FileName, ConfirmConversions, ReadOnly, AddToRecentFiles)
        $doc = $word.Documents.Open($it.src, $false, $true, $false)
        try { $doc.ExportAsFixedFormat($it.dst, 17) } finally { $doc.Close($false) }   # 17 = wdExportFormatPDF
      } elseif ($ext -eq '.xlsx') {
        if (-not $excel) { $excel = New-Object -ComObject Excel.Application; $excel.Visible = $false; $excel.DisplayAlerts = $false }
        $wb = $excel.Workbooks.Open($it.src, 0, $true)
        try { $wb.Worksheets.Item(1).ExportAsFixedFormat(0, $it.dst) } finally { $wb.Close($false) }   # 0 = xlTypePDF
      } else { throw "unsupported extension $ext" }
      $res.ok = (Test-Path -LiteralPath $it.dst)
    } catch { $res.error = $_.Exception.Message }
    ($res | ConvertTo-Json -Compress)
  }
} finally {
  if ($word) { try { $word.Quit(0) } catch {} }
  if ($excel) { try { $excel.Quit() } catch {} }
}
