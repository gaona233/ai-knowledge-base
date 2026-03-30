# AI Knowledge Base (RAG System)

企业级AI知识库系统，支持文档上传、向量化存储和智能问答。

## 技术栈

- 前端: Next.js 14 + TypeScript + Tailwind CSS
- 后端: Node.js + Express + TypeScript
- 向量数据库: Pinecone / Qdrant
- AI模型: OpenAI API

## 项目结构

```
ai-knowledge-base/
├── backend/          # Node.js后端服务
└── frontend/         # Next.js前端应用
```

## 快速开始

### 1. 配置环境变量

**后端：**
```bash
cd backend
cp .env.example .env
# 编辑.env文件，填入你的API密钥
```

**前端：**
```bash
cd frontend
cp .env.local.example .env.local
```

### 2. 安装依赖并启动

**后端：**
```bash
cd backend
npm install
npm run dev  # 运行在 http://localhost:3001
```

**前端：**
```bash
cd frontend
npm install
npm run dev  # 运行在 http://localhost:3000
```

### 3. 使用

1. 打开浏览器访问 http://localhost:3000
2. 上传PDF或TXT文档
3. 等待处理完成
4. 在问答框中输入问题
5. 获得基于文档的智能回答

## 文档

- [技术架构详解](./docs/TECHNICAL_DETAILS.md) - 系统设计、技术选型、优化方案
- [数据存储与准确性](./docs/DATA_STORAGE_AND_ACCURACY.md) - 数据处理策略、回复准确性优化
- [面试问答手册](./docs/INTERVIEW_GUIDE.md) - 常见面试问题及回答技巧

## 核心功能

- ✅ 文档上传（PDF、TXT）
- ✅ 自动文本分块和向量化
- ✅ 语义搜索
- ✅ 智能问答（RAG）
- ✅ 来源追溯

## 技术亮点

- 混合检索（向量 + 关键词）
- 重排序优化
- 多层缓存策略
- 成本优化
- 可扩展架构
