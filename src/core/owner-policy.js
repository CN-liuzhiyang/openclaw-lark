"use strict";
/**
 * Copyright (c) 2026 ByteDance Ltd. and/or its affiliates
 * SPDX-License-Identifier: MIT
 *
 * owner-policy.ts — 应用 Owner 访问控制策略。
 *
 * 从 uat-client.ts 迁移 owner 检查逻辑到独立 policy 层。
 * 提供 fail-close 策略（安全优先：授权发起路径）。
 */
import { getAppOwnerFallback } from './app-owner-fallback';
// ---------------------------------------------------------------------------
// Error class
// ---------------------------------------------------------------------------
/**
 * 非应用 owner 尝试执行 owner-only 操作时抛出。
 *
 * 注意：`appOwnerId` 仅用于内部日志，不应序列化到用户可见的响应中，
 * 以避免泄露 owner 的 open_id。
 */
export class OwnerAccessDeniedError extends Error {
    userOpenId;
    appOwnerId;
    constructor(userOpenId, appOwnerId) {
        super('Permission denied: Only the app owner is authorized to use this feature.');
        this.name = 'OwnerAccessDeniedError';
        this.userOpenId = userOpenId;
        this.appOwnerId = appOwnerId;
    }
}
// ---------------------------------------------------------------------------
// Policy functions
// ---------------------------------------------------------------------------
/**
 * 校验用户是否为应用 owner 或受信任白名单用户（fail-close 版本）。
 *
 * 检查顺序：
 * 1. 是 owner → 通过
 * 2. 不是 owner，但在 allowedUserIds 白名单中 → 通过
 * 3. 都不满足 → 拒绝
 *
 * - 获取 owner 失败时 → 拒绝（安全优先）
 *
 * 适用于：`executeAuthorize`（OAuth 授权发起）、`commands/auth.ts`（批量授权）等
 * 赋予实质性权限的入口。
 *
 * @param allowedUserIds - 额外允许的用户 open_id 列表（来自 config.channels.feishu.allowFrom）
 */
export async function assertOwnerAccessStrict(account, 
// eslint-disable-next-line @typescript-eslint/no-explicit-any
sdk, userOpenId, allowedUserIds) {
    const ownerOpenId = await getAppOwnerFallback(account, sdk);
    if (!ownerOpenId) {
        throw new OwnerAccessDeniedError(userOpenId, 'unknown');
    }
    // 1. owner 直接通过
    if (ownerOpenId === userOpenId) {
        return;
    }
    // 2. 白名单用户通过（排除通配符 "*"，通配符仅用于消息接收策略）
    if (Array.isArray(allowedUserIds)) {
        const trusted = allowedUserIds.filter((id) => id !== '*');
        if (trusted.includes(userOpenId)) {
            return;
        }
    }
    // 3. 拒绝
    throw new OwnerAccessDeniedError(userOpenId, ownerOpenId);
}
