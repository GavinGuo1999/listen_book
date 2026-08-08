# TTS 试听问题流程

## 记录

每个问题只保留能复现异常的最小完整句子，记录：

- 原始句子
- 问题类型
- 中文/英文音色和语速
- 实际听感与期望听感
- 当前版本

公开协作使用 GitHub 的“TTS 试听问题”模板。本地确认的问题写入
`samples/tts_feedback/issues.json`。

## 处理

1. 先复现问题，不直接修改全局韵律规则。
2. 能由切句或 TTS 参数规则稳定修复时，增加对应黄金样例。
3. 生成固定试听音频并人工评分。
4. 自动测试和试听都通过后，将问题标记为 `resolved` 并填写回归文件。

## 校验

```powershell
.venv\Scripts\python.exe scripts\validate_tts_feedback.py
.venv\Scripts\python.exe scripts\generate_tts_golden.py --dry-run
```

试听按钮、朗读预设和按书保存音色只在反馈数量足以证明需求后再设计。
