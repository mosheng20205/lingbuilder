#pragma once

#include <string>

// LingBuilder Interception 模块 —— 中文命令桥接接口（随用户工程编译，配合 bindings.commands 生成调用）。
//
// 句柄语义：拦截驱动_打开() 返回受管驱动会话句柄（0 表示失败，原因用 拦截驱动_取错误() 读取）；
// 用 拦截驱动_关闭() 释放。建议单句柄单线程使用。
// 事件语义：全部注入命令经 Interception 内核过滤驱动写入键鼠类驱动队列——
// 无 SendInput 的 INJECTED 标记，操作系统与浏览器都当真实硬件设备输入。
// 红线：安装/卸载驱动必须重启 Windows；仅用于桌面自动化与无障碍，禁止用于在线游戏。

// 管理与会话
bool 拦截驱动_已安装();
bool 拦截驱动_待重启生效();
bool 拦截驱动_运行时就绪();
bool 拦截驱动_安装引导();   // 官方原包下载+SHA256 校验+UAC 提权安装，装完必须重启
bool 拦截驱动_卸载引导();   // UAC 提权卸载，卸完必须重启
long long 拦截驱动_打开();
bool 拦截驱动_关闭(long long 句柄);
std::wstring 拦截驱动_取错误();

// 键盘（键名支持中文别名，见 docs/键名表.md）
bool 硬件键盘_注入按下(long long 句柄, const std::wstring& 键名);
bool 硬件键盘_注入弹起(long long 句柄, const std::wstring& 键名);
bool 硬件键盘_注入单击(long long 句柄, const std::wstring& 键名, long long 按住毫秒);
bool 硬件键盘_注入组合(long long 句柄, const std::wstring& 组合文本, long long 每步毫秒);
bool 硬件键盘_注入文本(long long 句柄, const std::wstring& 文本, long long 每键毫秒);   // 仅 ASCII
bool 硬件键盘_注入粘贴文本(long long 句柄, const std::wstring& 文本);                    // 中文通道
bool 硬件键盘_注入扫描码(long long 句柄, long long 扫描码, long long 是否扩展键, long long 是否弹起);
long long 硬件键盘_取扫描码(const std::wstring& 键名);

// 鼠标（像素坐标；多显示器传 是否虚拟桌面=真）
bool 硬件鼠标_注入移动到(long long 句柄, long long 横坐标, long long 纵坐标, long long 是否虚拟桌面);
bool 硬件鼠标_注入相对移动(long long 句柄, long long 横向增量, long long 纵向增量);
bool 硬件鼠标_注入左键单击(long long 句柄, long long 横坐标, long long 纵坐标, long long 是否先移动);
bool 硬件鼠标_注入右键单击(long long 句柄, long long 横坐标, long long 纵坐标, long long 是否先移动);
bool 硬件鼠标_注入中键单击(long long 句柄, long long 横坐标, long long 纵坐标, long long 是否先移动);
bool 硬件鼠标_注入左键按下(long long 句柄);
bool 硬件鼠标_注入左键弹起(long long 句柄);
bool 硬件鼠标_注入按钮(long long 句柄, long long 按钮编号, long long 是否按下);   // 1=左 2=右 3=中 4/5=侧
bool 硬件鼠标_注入滚轮(long long 句柄, long long 增量);                            // 120 一格，正=上
bool 硬件鼠标_注入横向滚轮(long long 句柄, long long 增量);                        // 120 一格，正=右

// 拦截/改写（二期）：真实输入拦截 + 透传/吞掉决策
bool 拦截_启动过滤(long long 句柄, long long 拦截键盘, long long 拦截鼠标);
bool 拦截_启动过滤掩码(long long 句柄, long long 键盘掩码, long long 鼠标掩码);
bool 拦截_停止过滤(long long 句柄);
long long 拦截_取事件(long long 句柄, long long 超时毫秒);
std::wstring 拦截_事件信息(long long 事件);
std::wstring 拦截_事件类型(long long 事件);
bool 拦截_转发事件(long long 事件);
bool 拦截_丢弃事件(long long 事件);
long long 拦截_积压数量(long long 句柄);
