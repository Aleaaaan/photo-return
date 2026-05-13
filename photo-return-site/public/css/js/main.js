// public/js/main.js
// 复制链接通用函数
function copyToClipboard(text) {
    navigator.clipboard.writeText(text).then(() => {
        alert('链接已复制到剪贴板');
    }).catch(() => {
        alert('手动复制吧');
    });
}

document.addEventListener('DOMContentLoaded', () => {
    // 为所有复制按钮绑定事件
    document.querySelectorAll('.copy-link-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const link = btn.getAttribute('data-link');
            copyToClipboard(link);
        });
    });
});