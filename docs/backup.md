# 工程备份与迁移

[打开专业工作台](https://clarkclive.github.io/WaveBoard/?view=studio) · [版本快照](revisions.md) · [基准波形](golden.md) · [English](#english)

浏览器换了配置文件、站点或端口，就会使用不同的本地存储。从在线版带一个工程到离线版时，可以把当前编辑、命名快照和保存的波形基准一起带走。

## 换一台电脑继续调试

1. 在设计页完成一次仿真。需要保留这次波形时，点 **历史与基准**，输入名称和备注后保存。用 **… → 版本快照** 保存需要长期对照的源码版本。
2. 点工作台顶部的工程名，打开 **备份与迁移**。也可以按 **Ctrl / ⌘ + K** 搜索“备份”。展开清单，检查工程文件、快照和基准数量。
3. 点 **下载备份**，保存 `.wbbackup` 文件。备份采用当前编辑器中的内容，即使还没运行新代码也能备份。它会带上全部历史快照中的源码和已保存的 VCD。文件未加密，请妥善存放。
4. 在目标浏览器或离线工作台打开 **备份与迁移 → 恢复备份**。选择文件，或将其拖到选择框。工作台先在本机检查内容，不运行工程代码。
5. 展开文件列表、快照和波形基准，确认名称、时间、采集长度和备注。点击 **恢复并打开副本**。原工程保留，副本有独立的工程编号和名称。重复恢复会再建一个副本。
6. 先审阅源码，再手动运行仿真。打开 **历史与基准**，选择恢复的基准，点 **对比**。在 **版本快照** 中查看旧代码与这份副本的逐行差异。

**清理旧浏览器数据前，请在目标端实际确认一次恢复结果。** 为避免带走另一窗口的部分记录，若备份期间快照或基准清单发生变化，导出会停止。点击 **刷新清单** 再试。

![导出前核对工程、快照和基准清单](backup.png)

## 哪些记录会迁移

| 文件                | 适合的用途   | 内容                                                     |
| ------------------- | ------------ | -------------------------------------------------------- |
| 工程 ZIP            | 交换当前设计 | 源码、测试台、数据文件、工程配置、激励及波形检查         |
| [复现包](review.md) | 复查单次仿真 | 工程、该次波形、日志、检查和报告                         |
| 工程备份            | 迁移一个工程 | 当前工程、所有命名快照、保存的基准波形及其备注和保存时间 |

临时波形、未命名的编辑撤销历史、[回归批次](regression.md)、本机工具偏好、练习进度和其他工程不会一起迁移。需要保留特定回归用例时，请另行下载报告与该种子的工程 ZIP。普通工程 ZIP 仍从工程菜单的 **导入 ZIP 或 HDL** 打开。

## 校验和边界

- 备份是一个外层不压缩的 ZIP 容器。把文件的副本重命名为 `.zip` 后，可以单独取出 `current.zip`、`snapshots/` 里的工程和 `baselines/` 里的原始 VCD。名称和时间在 `manifest.json` 中，文件名序号与清单对应。
- 清单格式为 `waveboard/backup/1`，工程配置为第 2 版。`manifest.sha256` 核对清单，清单内的大小和 SHA-256 值逐项核对有效载荷。校验值可发现传输损坏，不能证明发送者身份。只运行经过审阅的可信代码。
- 校验会重新读入各工程和每份 VCD。无法完整保留的设置、重复名称、缺失或意外成员、版本不兼容、格式错误、超过限制都会阻止恢复。处理在 Worker 内完成，单次打包或检查超过 60 秒会停止。
- 工程 ZIP 最多 4 MiB。每份工程最多 64 个源码及数据文件，合计 2 MiB。最多 20 个快照，合计 16 MiB。最多 4 个基准，合计 32 MiB。整个备份上限 52 MiB 加 128 KiB 容器余量。检查大型 VCD 需要额外内存。
- 恢复会先保存工作台中原有的工程。若另一窗口有冲突，请解决冲突后再恢复。新副本的快照和基准先写入独立编号，最后才将新工程加入项目库。正常失败会尝试清理临时记录。浏览器崩溃、强制关页或存储故障可能留下临时数据。恢复时请保持页面打开。

## English

Click the project name, then **Project backup**. Expand each section and check the file, snapshot and waveform lists. **Download backup** captures current edits, all named snapshots and saved waveform baselines with their notes and dates. Session traces, regression history, preferences and other projects stay in the original browser. Store the unencrypted `.wbbackup` file privately.

In the target browser, select **Project backup → Restore backup**. Choose the file, review the verified inventory, then choose **Restore and open copy**. The original stays in place. Verify the sources before simulating. Check that the copies, waveform comparisons and snapshot diffs work before clearing the original browser.

SHA-256 checks verify consistency only. They do not identify the sender. Each project ZIP has a 4 MiB limit. Up to 20 snapshots can use a combined 16 MiB, and up to four baselines can use a combined 32 MiB. The container is a ZIP with stored members. Rename a copy to `.zip` to extract the individual archives or VCD files. For a regular source ZIP use **Import ZIP / HDL**.
