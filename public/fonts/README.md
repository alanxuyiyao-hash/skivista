# 字体（自托管）

| 文件 | 来源 | 许可 | 说明 |
| --- | --- | --- | --- |
| `SkivistaDisplay.woff2` | 得意黑 Smiley Sans v2.0.1（atelierAnchor） | SIL OFL 1.1，见 `OFL-SmileySans.txt` | 按站内用到的 1469 个字符做了子集，按 OFL 保留字体名条款改名为 Skivista Display |
| `BarlowCondensed-SemiBold.woff2` / `-Medium.woff2` | Barlow Condensed（The Barlow Project） | SIL OFL 1.1，见 `OFL-BarlowCondensed.txt` | 只保留拉丁字母、数字和少量符号 |

新增目的地名称后，如出现缺字，用 `pyftsubset` 按 `docs`/`src` 里的文字重新生成子集。
