# AI知识库系统 - 技术架构文档

## 一、系统架构设计

### 1.1 整体架构
```
┌─────────────┐      ┌─────────────┐      ┌──────────────┐
│   Next.js   │ ───> │   Express   │ ───> │   Pinecone   │
│   Frontend  │      │   Backend   │      │  Vector DB   │
└─────────────┘      └─────────────┘      └──────────────┘
                            │
                            ↓
                     ┌──────────────┐
                     │  OpenAI API  │
                     │  (Embedding  │
                     │   + GPT-4)   │
                     └──────────────┘
```

### 1.2 数据流程

**文档上传流程：**
1. 用户上传PDF/TXT文档
2. 后端解析文档内容
3. 文本分块（Chunking）- 每块500词
4. 调用OpenAI Embedding API生成向量
5. 存储到Pinecone向量数据库

**问答流程（RAG）：**
1. 用户输入问题
2. 问题向量化（Embedding）
3. 在Pinecone中进行相似度搜索（Top-K=5）
4. 检索相关文档片段作为上下文
5. 将上下文+问题发送给GPT-4
6. 返回生成的答案

---

## 二、技术选型及理由

### 2.1 前端：Next.js 14

**选择理由：**
- **SSR/SSG支持**：提升首屏加载速度和SEO
- **App Router**：更好的路由管理和布局系统
- **React Server Components**：减少客户端JavaScript体积
- **内置优化**：自动代码分割、图片优化、字体优化
- **TypeScript原生支持**：类型安全

**优势：**
- 开发体验好，热更新快
- 生产环境性能优秀
- 社区活跃，生态丰富

### 2.2 后端：Node.js + Express

**选择理由：**
- **JavaScript全栈**：前后端统一语言，降低开发成本
- **异步I/O**：适合处理大量并发请求
- **轻量级**：Express框架简单灵活
- **生态丰富**：npm包生态完善

**优势：**
- 快速开发和迭代
- 适合I/O密集型应用（AI API调用）
- 易于部署和扩展

### 2.3 向量数据库：Pinecone

**选择理由：**
- **托管服务**：无需自建维护
- **高性能**：毫秒级向量检索
- **可扩展**：自动扩容
- **易用性**：API简单直观

**替代方案对比：**
| 方案 | 优势 | 劣势 |
|------|------|------|
| Pinecone | 托管、高性能、易用 | 成本较高 |
| Qdrant | 开源、功能强大 | 需要自建 |
| Milvus | 开源、企业级 | 部署复杂 |
| Weaviate | 开源、支持多模态 | 学习曲线陡 |

### 2.4 AI模型：OpenAI

**Embedding模型：text-embedding-ada-002**
- 1536维向量
- 性价比高（$0.0001/1K tokens）
- 支持多语言

**生成模型：GPT-4**
- 强大的理解和生成能力
- 支持长上下文（8K-32K tokens）
- 中文效果优秀

---

## 三、核心技术实现

### 3.1 文本分块策略（Chunking）

**当前实现：**
```typescript
function splitText(text: string, chunkSize: number): string[] {
  const words = text.split(/\s+/);
  const chunks: string[] = [];

  for (let i = 0; i < words.length; i += chunkSize) {
    chunks.push(words.slice(i, i + chunkSize).join(' '));
  }

  return chunks;
}
```

**优化方案：**

1. **滑动窗口（Sliding Window）**
```typescript
// 添加重叠部分，避免语义断裂
function splitTextWithOverlap(text: string, chunkSize: number, overlap: number) {
  const words = text.split(/\s+/);
  const chunks: string[] = [];

  for (let i = 0; i < words.length; i += chunkSize - overlap) {
    chunks.push(words.slice(i, i + chunkSize).join(' '));
  }

  return chunks;
}
```

2. **语义分块**
- 按段落分割
- 保持句子完整性
- 使用NLP工具识别语义边界

3. **动态分块**
- 根据文档类型调整chunk大小
- 代码文档：按函数/类分块
- 长文档：按章节分块

### 3.2 向量检索优化

**当前实现：**
```typescript
const queryResponse = await index.query({
  vector: queryEmbedding,
  topK: 5,
  includeMetadata: true,
});
```

**优化方案：**

1. **混合检索（Hybrid Search）**
```typescript
// 结合向量检索和关键词检索
const results = await hybridSearch({
  vector: queryEmbedding,
  keywords: extractKeywords(question),
  alpha: 0.7, // 向量权重
});
```

2. **重排序（Reranking）**
```typescript
// 使用Cross-Encoder模型对结果重排序
const reranked = await rerank(queryResponse.matches, question);
```

3. **过滤和元数据**
```typescript
// 添加时间、来源等过滤条件
const queryResponse = await index.query({
  vector: queryEmbedding,
  topK: 10,
  filter: {
    timestamp: { $gte: '2024-01-01' },
    department: 'engineering'
  }
});
```

### 3.3 Prompt工程

**当前实现：**
```typescript
const systemPrompt = '你是一个专业的知识库助手。根据提供的上下文回答用户问题。';
```

**优化方案：**

1. **Few-Shot Learning**
```typescript
const systemPrompt = `你是一个专业的知识库助手。

示例1：
上下文：公司成立于2020年...
问题：公司什么时候成立的？
回答：根据文档，公司成立于2020年。

示例2：
上下文：[无相关信息]
问题：CEO是谁？
回答：抱歉，我在知识库中没有找到相关信息。

现在请回答用户的问题：`;
```

2. **Chain-of-Thought**
```typescript
const systemPrompt = `请按以下步骤思考：
1. 分析问题的核心意图
2. 在上下文中查找相关信息
3. 综合信息给出准确答案
4. 如果信息不足，明确说明`;
```

3. **引用来源**
```typescript
const systemPrompt = `回答时请引用具体的文档来源，格式如下：
根据[文档名称]，答案是...`;
```

---

## 四、性能优化方案

### 4.1 缓存策略

**1. Redis缓存**
```typescript
// 缓存常见问题的答案
const cacheKey = `query:${hash(question)}`;
const cached = await redis.get(cacheKey);

if (cached) {
  return JSON.parse(cached);
}

// 查询后缓存结果
await redis.setex(cacheKey, 3600, JSON.stringify(result));
```

**2. Embedding缓存**
```typescript
// 缓存问题的embedding，避免重复计算
const embeddingCache = new Map<string, number[]>();
```

### 4.2 批处理

**文档上传批处理：**
```typescript
// 批量生成embedding，减少API调用次数
const embeddings = await openai.embeddings.create({
  model: 'text-embedding-ada-002',
  input: chunks, // 一次处理多个chunk
});

// 批量插入Pinecone
await index.upsert(vectors, { batchSize: 100 });
```

### 4.3 并发控制

```typescript
import pLimit from 'p-limit';

const limit = pLimit(5); // 限制并发数

const vectors = await Promise.all(
  chunks.map((chunk, i) =>
    limit(async () => {
      const embedding = await createEmbedding(chunk);
      return { id: `${i}`, values: embedding, metadata: { text: chunk } };
    })
  )
);
```

### 4.4 流式响应

```typescript
// 使用SSE实现流式输出
const stream = await openai.chat.completions.create({
  model: 'gpt-4',
  messages: [...],
  stream: true,
});

for await (const chunk of stream) {
  res.write(`data: ${JSON.stringify(chunk)}\n\n`);
}
```

---

## 五、可扩展性设计

### 5.1 微服务架构

```
┌──────────────┐
│  API Gateway │
└──────┬───────┘
       │
   ┌───┴────┬─────────┬──────────┐
   │        │         │          │
┌──▼───┐ ┌─▼────┐ ┌──▼─────┐ ┌──▼────┐
│Upload│ │Search│ │Generate│ │ Auth  │
│Service│ │Service│ │Service │ │Service│
└──────┘ └──────┘ └────────┘ └───────┘
```

### 5.2 消息队列

```typescript
// 使用RabbitMQ/Kafka处理文档上传
await queue.publish('document.upload', {
  fileId: file.id,
  userId: user.id,
});

// Worker异步处理
queue.subscribe('document.upload', async (msg) => {
  await processDocument(msg.fileId);
});
```

### 5.3 多租户支持

```typescript
// 使用namespace隔离不同租户的数据
const index = pinecone.index('knowledge-base');
const namespace = index.namespace(tenantId);

await namespace.upsert(vectors);
```

---

## 六、安全性考虑

### 6.1 认证授权

```typescript
// JWT认证
import jwt from 'jsonwebtoken';

const authMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Unauthorized' });
  }
};

app.use('/api', authMiddleware);
```

### 6.2 文件上传安全

```typescript
// 文件类型验证
const allowedMimeTypes = ['application/pdf', 'text/plain'];

if (!allowedMimeTypes.includes(file.mimetype)) {
  throw new Error('Invalid file type');
}

// 文件大小限制
const maxSize = 10 * 1024 * 1024; // 10MB

if (file.size > maxSize) {
  throw new Error('File too large');
}

// 病毒扫描
await scanFile(file.buffer);
```

### 6.3 输入验证

```typescript
import { z } from 'zod';

const querySchema = z.object({
  question: z.string().min(1).max(500),
});

const { question } = querySchema.parse(req.body);
```

### 6.4 Rate Limiting

```typescript
import rateLimit from 'express-rate-limit';

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15分钟
  max: 100, // 最多100个请求
});

app.use('/api', limiter);
```

---

## 七、监控和日志

### 7.1 日志系统

```typescript
import winston from 'winston';

const logger = winston.createLogger({
  level: 'info',
  format: winston.format.json(),
  transports: [
    new winston.transports.File({ filename: 'error.log', level: 'error' }),
    new winston.transports.File({ filename: 'combined.log' }),
  ],
});

logger.info('Document uploaded', {
  userId: user.id,
  fileId: file.id,
  chunks: chunks.length,
});
```

### 7.2 性能监控

```typescript
// 记录API响应时间
app.use((req, res, next) => {
  const start = Date.now();

  res.on('finish', () => {
    const duration = Date.now() - start;
    logger.info('API call', {
      method: req.method,
      path: req.path,
      duration,
      status: res.statusCode,
    });
  });

  next();
});
```

### 7.3 错误追踪

```typescript
// 使用Sentry进行错误追踪
import * as Sentry from '@sentry/node';

Sentry.init({ dsn: process.env.SENTRY_DSN });

app.use(Sentry.Handlers.errorHandler());
```

---

## 八、成本优化

### 8.1 Token优化

**1. 减少Embedding调用**
- 缓存常见问题的embedding
- 批量处理减少API调用

**2. 优化Prompt长度**
```typescript
// 只传递最相关的上下文
const context = queryResponse.matches
  .slice(0, 3) // 只取前3个最相关的
  .map(m => m.metadata?.text)
  .join('\n\n');
```

**3. 使用更便宜的模型**
- 简单问题使用GPT-3.5-turbo
- 复杂问题使用GPT-4

```typescript
const model = isComplexQuery(question) ? 'gpt-4' : 'gpt-3.5-turbo';
```

### 8.2 向量数据库优化

**1. 降维**
```typescript
// 使用PCA降维，减少存储成本
const reducedEmbedding = pca.transform(embedding, 768); // 1536 -> 768
```

**2. 量化**
- 使用int8量化减少存储空间
- 牺牲少量精度换取成本降低

---

## 九、常见面试问题

### Q1: 为什么选择RAG而不是Fine-tuning？

**回答：**
- **实时性**：RAG可以实时更新知识，Fine-tuning需要重新训练
- **成本**：Fine-tuning成本高（数据准备+训练），RAG只需存储和检索
- **可解释性**：RAG可以追溯答案来源，Fine-tuning是黑盒
- **灵活性**：RAG可以动态调整检索策略，Fine-tuning固定

### Q2: 如何处理多语言文档？

**回答：**
1. 使用多语言Embedding模型（如text-embedding-ada-002）
2. 在metadata中标记语言
3. 检索时过滤相同语言的文档
4. 使用支持多语言的LLM（如GPT-4）

### Q3: 如何评估RAG系统的效果？

**回答：**
1. **准确性指标**：
   - 答案正确率
   - 检索召回率（Recall@K）
   - 检索精确率（Precision@K）

2. **质量指标**：
   - BLEU/ROUGE分数
   - 人工评估

3. **性能指标**：
   - 响应时间
   - Token消耗
   - 成本

### Q4: 如何处理长文档？

**回答：**
1. **分层检索**：先检索章节，再检索段落
2. **Map-Reduce**：分别处理每个chunk，最后汇总
3. **摘要**：先生成摘要，再基于摘要回答
4. **上下文压缩**：使用LLMLingua等工具压缩上下文

### Q5: 如何防止幻觉（Hallucination）？

**回答：**
1. **严格的Prompt**：明确要求只基于上下文回答
2. **置信度阈值**：检索相似度低于阈值时拒绝回答
3. **引用来源**：要求模型引用具体文档
4. **后处理验证**：检查答案是否在上下文中

---

## 十、未来优化方向

### 10.1 多模态支持
- 支持图片、表格、图表
- 使用GPT-4V或LLaVA处理视觉内容

### 10.2 对话记忆
- 维护对话历史
- 支持多轮对话
- 上下文理解

### 10.3 主动学习
- 收集用户反馈
- 自动优化检索策略
- 持续改进答案质量

### 10.4 知识图谱
- 构建实体关系图
- 结合图检索和向量检索
- 提升复杂问题的回答能力
