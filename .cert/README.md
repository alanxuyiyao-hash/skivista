# 手机真机调试用的本地证书

`npm run dev:phone` 用这里的自签证书在局域网开 HTTPS（端口 5174）。iPhone 只有在 HTTPS 页面里才允许网页读取倾斜角度，所以「倾斜转弯」必须这样测。

证书只对 `localhost`、`127.0.0.1` 和生成时这台 Mac 的局域网地址 `192.168.31.94` 有效。换了 Wi-Fi、地址变了，就在项目根目录重新生成：

```bash
openssl req -x509 -newkey rsa:2048 -nodes -days 397 -keyout .cert/dev-key.pem -out .cert/dev-cert.pem -subj "/CN=skivista-dev" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1,IP:$(ipconfig getifaddr en0)" -addext "extendedKeyUsage=serverAuth"
```

私钥只用于本机开发，不要上传或分享。
