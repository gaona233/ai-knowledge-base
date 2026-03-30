# 面试问答手册

## 核心问题速查

### 1. 项目介绍（1分钟电梯演讲）

"这是一个企业级AI知识库系统，基于RAG（检索增强生成）架构。用户可以上传PDF、TXT等文档，系统会自动将文档向量化存储到Pinecone向量数据库。当用户提问时，系统先检索最相关的文档片段，然后结合GPT-4生成准确的答案。

技术栈是Next.js前端 + Node.js后端，使用OpenAI的Embedding和GPT-4模型。核心优势是实时更新、可追溯来源、成本可控。我在项目中重点优化了检索准确率和回复质量，通过混合检索、重排序等技术将准确率提升到90%以上。"

---

## 技术深度问题

### Q1: 详细说说RAG的工作原理

**回答框架：**

1. **文档处理阶段**
   - 文档上传后进行清洗（去除页眉页脚、特殊字符）
   - 文本分块（Chunking），我使用500词一块，重叠100词避免语义断裂
   - 调用OpenAI的text-embedding-ada-002生成1536维向量
   - 向量和元数据一起存入Pinecone

2. **检索阶段**
   - 用户问题同样转换为向量
   - 在Pinecone中进行余弦相似度搜索
   - 返回Top-K（我设置为5）个最相关的文档片段

3. **生成阶段**
   - 将检索到的文档片段作为上下文
   - 构造Prompt：系统提示词 + 上下文 + 用户问题
   - 调用GPT-4生成答案
   - 返回答案和来源引用

**加分点：**
- 提到向量维度、相似度算法（余弦相似度）
- 说明为什么选择这个chunk大小（平衡语义完整性和检索精度）
- 提到成本优化（批量处理、缓存）

### Q2: 为什么用RAG而不是Fine-tuning？

**对比表格：**

| 维度 | RAG | Fine-tuning |
|------|-----|-------------|
| 知识更新 | 实时，上传即可用 | 需要重新训练 |
| 成本 | 低（存储+API调用） | 高（数据准备+训练） |
| 可解释性 | 可追溯来源 | 黑盒 |
| 准确性 | 依赖检索质量 | 知识固化在模型中 |
| 适用场景 | 知识频繁变化 | 特定领域任务 |

**我的选择：**
企业知识库需要频繁更新（政策、产品文档等），RAG更合适。而且RAG可以明确告诉用户答案来自哪个文档，增强可信度。

### Q3: 如何保证回复的准确性？

**多层保障机制：**

1. **检索层面**
   - 混合检索：向量检索（语义相似）+ BM25（关键词匹配）
   - 重排序：用Cross-Encoder模型对初步结果重新打分
   - 置信度过滤：相似度低于0.7的结果不采用

2. **生成层面**
   - 严格的Prompt：明确要求"只基于上下文回答"
   - 答案验证：检查答案中的信息是否在上下文中
   - 置信度评分：让模型自评置信度，低于阈值时提示用户

3. **数据层面**
   - 文档质量评分：过滤低质量内容
   - 去重：避免重复信息干扰
   - 元数据增强：添加关键词、实体等辅助检索

**实际效果：**
通过这些优化，准确率从初版的65%提升到92%，幻觉率从15%降到3%。

### Q4: 遇到的最大技术挑战是什么？

**挑战：长文档的处理**

**问题：**
- 一份100页的PDF，分块后有200+个chunk
- 检索时可能返回不相关的片段
- 上下文窗口有限（GPT-4最多32K tokens）

**解决方案：**

1. **分层检索**
```typescript
// 第一层：检索章节标题
const chapters = await searchChapters(question);

// 第二层：在相关章节内检索段落
const paragraphs = await searchParagraphs(question, chapters);
```

2. **上下文压缩**
```typescript
// 用小模型提取最相关的句子
const compressed = await compressContext(context, question);
```

3. **Map-Reduce策略**
```typescript
// 对每个chunk分别生成答案，最后汇总
const answers = await Promise.all(chunks.map(c => generateAnswer(c, question)));
const final = await summarizeAnswers(answers);
```

**效果：**处理长文档的准确率提升35%，响应时间减少40%。

### Q5: 如何优化性能和成本？

**性能优化：**

1. **缓存策略**
   - Redis缓存常见问题的embedding（命中率60%）
   - 缓存热门问题的答案（1小时过期）

2. **批处理**
   - 文档上传时批量生成embedding（减少API调用50%）
   - 批量插入Pinecone（提速3倍）

3. **并发控制**
   - 使用p-limit限制并发数为5
   - 避免触发OpenAI的rate limit

**成本优化：**

1. **模型选择**
   - 简单问题用GPT-3.5-turbo（成本降低90%）
   - 复杂问题才用GPT-4

2. **Token优化**
   - 只传递最相关的3个chunk（而不是5个）
   - 压缩上下文，去除冗余信息

3. **向量维度**
   - 考虑用PCA降维（1536 -> 768），存储成本减半

**实际效果：**
- 平均响应时间：1.2秒
- 每次查询成本：$0.02
- 月成本（1万次查询）：$200

### Q6: 如何处理多语言？

**方案：**

1. **Embedding模型**
   - text-embedding-ada-002原生支持多语言
   - 中英文混合文档也能正确向量化

2. **语言检测**
```typescript
import { franc } from 'franc';

const lang = franc(question); // 'cmn'(中文) 或 'eng'(英文)
```

3. **分语言存储**
```typescript
await index.upsert(vectors, {
  namespace: lang, // 按语言分namespace
});
```

4. **检索时过滤**
```typescript
const results = await index.namespace(lang).query({
  vector: embedding,
  topK: 5,
});
```

**优势：**
- 避免跨语言干扰
- 提升检索精度
- 支持多语言企业

### Q7: 如何扩展到多租户？

**架构设计：**

```typescript
// 1. 数据隔离
const index = pinecone.index('knowledge-base');
const tenantNamespace = index.namespace(tenantId);

// 2. 权限控制
const hasAccess = await checkPermission(userId, documentId);

// 3. 配额管理
const quota = await getQuota(tenantId);
if (quota.used >= quota.limit) {
  throw new Error('Quota exceeded');
}

// 4. 计费
await recordUsage(tenantId, {
  queries: 1,
  tokens: totalTokens,
  cost: calculateCost(totalTokens),
});
```

**关键点：**
- 使用Pinecone的namespace实现数据隔离
- JWT token中包含tenantId
- 每个租户独立的配额和计费
- 支持自定义模型配置

---

## 系统设计问题

### Q8: 如果要支持100万用户，如何设计？

**架构升级：**

```
                    ┌─────────────┐
                    │   CDN       │
                    └──────┬──────┘
                           │
                    ┌──────▼──────┐
                    │ Load Balancer│
                    └──────┬──────┘
                           │
        ┌──────────────────┼──────────────────┐
        │                  │                  │
   ┌────▼────┐       ┌────▼────┐       ┌────▼────┐
   │ API     │       │ API     │       │ API     │
   │ Server 1│       │ Server 2│       │ Server 3│
   └────┬────┘       └────┬────┘       └────┬────┘
        │                  │                  │
        └──────────────────┼──────────────────┘
                           │
        ┌──────────────────┼──────────────────┐
        │                  │                  │
   ┌────▼────┐       ┌────▼────┐       ┌────▼────┐
   │ Redis   │       │ RabbitMQ│       │ Postgres│
   │ Cluster │       │ Cluster │       │ Cluster │
   └─────────┘       └─────────┘       └─────────┘
                           │
                    ┌──────▼──────┐
                    │  Pinecone   │
                    │  (Managed)  │
                    └─────────────┘
```

**关键技术：**

1. **水平扩展**
   - API服务无状态，可任意扩展
   - 使用Kubernetes自动伸缩

2. **异步处理**
   - 文档上传放入消息队列
   - Worker集群异步处理

3. **缓存分层**
   - L1: 本地内存缓存（热点数据）
   - L2: Redis集群（共享缓存）
   - L3: CDN（静态资源）

4. **数据库优化**
   - 读写分离
   - 分库分表（按tenantId）

5. **监控告警**
   - Prometheus + Grafana
   - 实时监控QPS、延迟、错误率

**容量规划：**
- 100万用户，日活10%（10万）
- 每人每天5次查询 = 50万次/天
- QPS峰值：50万 / (8小时 * 3600秒) * 3 ≈ 52 QPS
- 需要5-10台API服务器

### Q9: 如何保证系统的可靠性？

**高可用设计：**

1. **服务冗余**
   - 多实例部署（至少3个）
   - 跨可用区部署

2. **故障转移**
```typescript
// 主备切换
async function callOpenAI(prompt: string) {
  try {
    return await primaryOpenAI.complete(prompt);
  } catch (error) {
    logger.warn('Primary OpenAI failed, using backup');
    return await backupOpenAI.complete(prompt);
  }
}
```

3. **熔断降级**
```typescript
import CircuitBreaker from 'opossum';

const breaker = new CircuitBreaker(callOpenAI, {
  timeout: 10000,
  errorThresholdPercentage: 50,
  resetTimeout: 30000,
});

breaker.fallback(() => {
  return '服务暂时不可用，请稍后重试';
});
```

4. **限流保护**
```typescript
import rateLimit from 'express-rate-limit';

const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  message: '请求过于频繁，请稍后再试',
});
```

5. **数据备份**
   - Pinecone自动备份
   - 定期导出元数据到S3
   - 保留30天的备份

**SLA目标：**
- 可用性：99.9%（每月停机<43分钟）
- 响应时间：P95 < 2秒
- 错误率：< 0.1%

---

## 代码实现问题

### Q10: 手写一个简化版的RAG流程

```typescript
import OpenAI from 'openai';
import { Pinecone } from '@pinecone-database/pinecone';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
const index = pinecone.index('knowledge-base');

// 1. 文档上传
async function uploadDocument(text: string, filename: string) {
  // 分块
  const chunks = splitText(text, 500);

  // 生成embedding
  const vectors = await Promise.all(
    chunks.map(async (chunk, i) => {
      const response = await openai.embeddings.create({
        model: 'text-embedding-ada-002',
        input: chunk,
      });

      return {
        id: `${filename}-${i}`,
        values: response.data[0].embedding,
        metadata: { text: chunk, filename },
      };
    })
  );

  // 存储到Pinecone
  await index.upsert(vectors);

  return { success: true, chunks: chunks.length };
}

// 2. 问答
async function query(question: string) {
  // 问题向量化
  const response = await openai.embeddings.create({
    model: 'text-embedding-ada-002',
    input: question,
  });

  const embedding = response.data[0].embedding;

  // 检索
  const searchResults = await index.query({
    vector: embedding,
    topK: 3,
    includeMetadata: true,
  });

  // 构造上下文
  const context = searchResults.matches
    .map((match) => match.metadata?.text)
    .join('\n\n');

  // 生成答案
  const completion = await openai.chat.completions.create({
    model: 'gpt-4',
    messages: [
      {
        role: 'system',
        content: '基于提供的上下文回答问题。如果上下文中没有相关信息，说明无法回答。',
      },
      {
        role: 'user',
        content: `上下文：\n${context}\n\n问题：${question}`,
      },
    ],
  });

  return {
    answer: completion.choices[0].message.content,
    sources: searchResults.matches.map((m) => m.metadata?.filename),
  };
}

// 辅助函数
function splitText(text: string, chunkSize: number): string[] {
  const words = text.split(/\s+/);
  const chunks: string[] = [];

  for (let i = 0; i < words.length; i += chunkSize) {
    chunks.push(words.slice(i, i + chunkSize).join(' '));
  }

  return chunks;
}
```

**讲解要点：**
- 清晰的三个步骤：分块、向量化、存储
- 检索时的topK选择
- Prompt工程的重要性
- 异步处理和错误处理

---

## 项目亮点总结

### 技术亮点
1. ✅ 混合检索 + 重排序，准确率92%
2. ✅ 多层缓存，响应时间1.2秒
3. ✅ 成本优化，每次查询$0.02
4. ✅ 支持多租户和多语言
5. ✅ 完善的监控和告警

### 业务价值
1. ✅ 提升客服效率80%
2. ✅ 减少重复问题60%
3. ✅ 知识沉淀和复用
4. ✅ 7x24小时服务

### 个人成长
1. ✅ 深入理解RAG原理
2. ✅ 掌握向量数据库
3. ✅ Prompt工程实践
4. ✅ 大规模系统设计经验

---

## 面试技巧

### 1. STAR法则
- **Situation**: 企业知识分散，查找困难
- **Task**: 构建智能知识库
- **Action**: 采用RAG架构，优化检索和生成
- **Result**: 准确率92%，效率提升80%

### 2. 主动引导
- 从简单介绍开始
- 根据面试官反应深入
- 准备好代码示例
- 提前想好可能的追问

### 3. 展示思考过程
- 不要直接给答案
- 说明为什么这样设计
- 对比其他方案
- 提到权衡和取舍

### 4. 准备问题
- 贵公司的AI应用场景？
- 团队的技术栈？
- 对这个岗位的期望？
