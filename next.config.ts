import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 构建并发限制为 1，降低内存峰值（沙盒环境内存有限）
  experimental: {
    cpus: 1,
  },
  // 素材库文件解析（2027-01-01）：docx / pdf 解析库按原生依赖处理，不参与 Next 打包
  serverExternalPackages: ["mammoth", "pdf-parse"],
};

export default nextConfig;
