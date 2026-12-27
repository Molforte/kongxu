# 导入专业版网表与 BOM

要自动接线，请在嘉立创 EDA 专业版原理图中选择 **文件 → 导出 → 导出网表**，选择嘉立创 EDA（专业版）`.enet` 和完整原理图范围。保留位号、封装名称及引脚属性。参见[官方导出指南](https://prodocs.lceda.cn/cn/schematic/export-netlist)和[官方格式说明](https://github.com/easyeda/easyeda-netlist-format/blob/main/easyeda-pro-netlist-format-en.md)。不直接读取工程文件、图片、`.tel` 或 `.net`。

仅解析 2.0.0 JSON。读取 components 下各项的 props.Designator、Value（没有则使用 DeviceName 或封装）、FootprintName（不是 Footprint 库 ID）及 pinInfoMap。物理脚号从 1 连续编号，必须与 number 一致，包括未接脚。net 空串表示未接，其余按原名区分大小写，保留自动网络如 $1N2。跳过 Convert to PCB 为 no 的器件，不按 Add into BOM 筛选。不会迁移 PCB 坐标、设计规则、差分或等长约束。

**只有 BOM 时**：另存为 UTF-8、英文逗号分隔的 CSV。位号列 Designator、Ref、Reference 或位号；封装列 FootprintName、Footprint、Package、封装名称或封装。值列可省略。合并位号含英文逗号时用双引号；数量不用于生成位号，不展开 R1-R10。BOM 没有电气连接，须手动接线。

```csv
位号,值,封装
U1,AT89C51,DIP-40_LS15.24
"R1,R2",10k,AXIAL-P10.16
J1,电源,HDR-TH_1x02_P2.54
K1,自定义示例,"PINS:0,0;2,0;0,3;2,3"
```

## 核对孔位

- 2.54 mm 网格，元件面左上为 (0,0)，向右、下为正。仅描述脚位，不保证外壳间隙、载流量或实际脚序。
- DIP 顶视，缺口朝上，1 脚左上，左列向下再沿右列向上。裸名 DIP-4/6/8/14/16/18/20 约定排距 7.62 mm，DIP-40 约定 15.24 mm。宽窄版请务必显式标注，如 DIP-28_LS7.62、DIP-28_LS15.24。支持 DIP-8_L9.3-W6.4-P2.54-LS7.62 形式。
- 单排针 HDR-TH_1x04_P2.54 从左向右；双脚件如 RES-TH_L6.3-D2.5-P10.16、LED-TH_BD5.0-P2.54、RADIAL-P5.08 左 1 右 2。请按数据手册核实极性。5 mm 不会自动舍入到 5.08 mm。
- 其他封装：在导出文件副本的封装列或 props.FootprintName 中写 `PINS:0,0;2,0;1,3`，按物理脚号依次列出各脚孔坐标，单轴 0–99，最多 100 脚，不可重复。CSV 中务必加双引号。不要把贴片件简单改名当成直插件；换用转接板时先核对转接脚序。
- 遇到未知封装、脚号缺失、重复位号等会中止整次解析。位号限英文字母开头、字母数字和下划线，最长 32 字符。上限 500 件、2000 脚、800 万字符。不会主动联网。导出分享前检查元件名称及网络名是否含私密信息。

在项目目录运行 `node import.test.js`。测试使用自构造的官方结构样例，并非实物工程验收；[官方精简示例](https://github.com/easyeda/easyeda-netlist-format/blob/main/example/easyeda-pro-netlist-example-lite.enet)含 R0603 等贴片封装，应拒绝而非猜测孔距。
