const { Client } = require('discord.js-selfbot-v13');
const readline = require('readline-sync');
const axios = require('axios');
const fs = require('fs');
const path = require('path');

if (process.platform === 'win32') {
    try { require('child_process').execSync('chcp 65001 > nul'); } catch(e) {}
}

const CONFIG = {
    TEMP_DIR: './temp_icons',
    REQUEST_DELAY: 300,
    CHANNEL_DELAY: 500,
    GRADIENT: {
        start: { r: 156, g: 0, b: 255 },
        end: { r: 0, g: 0, b: 255 }
    }
};

const COLORS = {
    green: '\x1b[32m',
    red: '\x1b[31m',
    yellow: '\x1b[33m',
    cyan: '\x1b[36m',
    reset: '\x1b[0m'
};

if (!fs.existsSync(CONFIG.TEMP_DIR)) {
    fs.mkdirSync(CONFIG.TEMP_DIR);
}

function gradientText(text) {
    const chars = text.split('');
    const steps = chars.length;
    let result = '';
    
    for (let i = 0; i < steps; i++) {
        const ratio = i / steps;
        const r = Math.floor(CONFIG.GRADIENT.start.r + (CONFIG.GRADIENT.end.r - CONFIG.GRADIENT.start.r) * ratio);
        const g = Math.floor(CONFIG.GRADIENT.start.g + (CONFIG.GRADIENT.end.g - CONFIG.GRADIENT.start.g) * ratio);
        const b = Math.floor(CONFIG.GRADIENT.start.b + (CONFIG.GRADIENT.end.b - CONFIG.GRADIENT.start.b) * ratio);
        result += `\x1b[38;2;${r};${g};${b}m${chars[i]}${COLORS.reset}`;
    }
    return result;
}

const log = {
    success: (msg) => console.log(`${COLORS.green}[+]${COLORS.reset} ${gradientText(msg)}`),
    error: (msg) => console.log(`${COLORS.red}[-]${COLORS.reset} ${gradientText(msg)}`),
    warning: (msg) => console.log(`${COLORS.yellow}[WARNING]${COLORS.reset} ${gradientText(msg)}`),
    info: (msg) => console.log(`${COLORS.cyan}[i]${COLORS.reset} ${gradientText(msg)}`)
};

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function downloadImage(url, filepath) {
    if (!url) return null;
    try {
        const response = await axios({ url, responseType: 'arraybuffer' });
        fs.writeFileSync(filepath, response.data);
        return filepath;
    } catch {
        return null;
    }
}

async function cleanGuild(guild) {
    log.info('Очистка целевого сервера...');
    
    const rolesToDelete = [...guild.roles.cache.values()]
        .filter(r => r.name !== '@everyone' && !r.managed);
    
    for (const role of rolesToDelete) {
        await role.delete();
        log.success(`Удалена роль: ${role.name}`);
        await wait(CONFIG.REQUEST_DELAY);
    }
    
    const channelsToDelete = [...guild.channels.cache.values()];
    for (const channel of channelsToDelete) {
        await channel.delete();
        log.success(`Удален канал: ${channel.name || channel.id}`);
        await wait(CONFIG.REQUEST_DELAY);
    }
    
    log.success(`Целевой сервер очищен`);
}

async function copyServerImages(source, target) {
    log.info(`Копирование изображений сервера...`);
    
    if (source.icon) {
        const iconPath = `${CONFIG.TEMP_DIR}/server_icon.png`;
        await downloadImage(`https://cdn.discordapp.com/icons/${source.id}/${source.icon}.png`, iconPath);
        await target.setIcon(fs.readFileSync(iconPath));
        log.success(`Иконка сервера скопирована`);
        fs.unlinkSync(iconPath);
    }
    
    if (source.banner) {
        const bannerPath = `${CONFIG.TEMP_DIR}/server_banner.png`;
        await downloadImage(`https://cdn.discordapp.com/banners/${source.id}/${source.banner}.png`, bannerPath);
        await target.setBanner(fs.readFileSync(bannerPath));
        log.success(`Баннер сервера скопирован`);
        fs.unlinkSync(bannerPath);
    }
}

async function copyRoles(source, target) {
    log.info(`Копирование ролей...`);
    
    const roleMap = new Map();
    const roles = [...source.roles.cache.values()]
        .filter(r => r.name !== '@everyone' && !r.managed)
        .sort((a, b) => b.position - a.position);
    
    for (const role of roles) {
        let iconBuffer = null;
        
        if (role.icon) {
            const iconPath = `${CONFIG.TEMP_DIR}/role_icon_${role.id}.png`;
            await downloadImage(`https://cdn.discordapp.com/role-icons/${role.id}/${role.icon}.png`, iconPath);
            if (fs.existsSync(iconPath)) {
                iconBuffer = fs.readFileSync(iconPath);
            }
        }
        
        try {
            const newRole = await target.roles.create({
                name: role.name,
                color: role.color,
                permissions: role.permissions,
                hoist: role.hoist,
                mentionable: role.mentionable,
                icon: iconBuffer,
                position: role.position
            });
            
            roleMap.set(role.id, newRole.id);
            log.success(`Создана роль: ${role.name}`);
            
            if (iconBuffer && fs.existsSync(`${CONFIG.TEMP_DIR}/role_icon_${role.id}.png`)) {
                fs.unlinkSync(`${CONFIG.TEMP_DIR}/role_icon_${role.id}.png`);
            }
            
            await wait(CONFIG.REQUEST_DELAY);
        } catch (err) {
            try {
                const newRole = await target.roles.create({
                    name: role.name,
                    color: role.color,
                    permissions: role.permissions,
                    hoist: role.hoist,
                    mentionable: role.mentionable,
                    position: role.position
                });
                roleMap.set(role.id, newRole.id);
                log.success(`Создана роль: ${role.name}`);
            } catch (err2) {
                log.error(`Ошибка создания роли ${role.name}: ${err2.message}`);
            }
        }
    }
    
    return roleMap;
}

async function copyCategories(source, target, roleMap) {
    log.info(`Копирование категорий...`);
    
    const categoryMap = new Map();
    const categories = [...source.channels.cache.values()]
        .filter(c => c.type === 'GUILD_CATEGORY');
    
    for (const category of categories) {
        try {
            const newCategory = await target.channels.create(category.name, {
                type: 'GUILD_CATEGORY',
                position: category.position
            });
            categoryMap.set(category.id, newCategory.id);
            log.success(`Создана категория: ${category.name}`);
            await wait(CONFIG.REQUEST_DELAY);
        } catch (err) {
            log.error(`Ошибка создания категории ${category.name}: ${err.message}`);
        }
    }
    
    return categoryMap;
}

async function copyTextChannels(source, target, roleMap, categoryMap) {
    log.info(`Копирование текстовых каналов...`);
    
    const textChannels = [...source.channels.cache.values()]
        .filter(c => c.type === 'GUILD_TEXT');
    
    for (const channel of textChannels) {
        try {
            const parentId = channel.parentId ? categoryMap.get(channel.parentId) : null;
            const parent = parentId ? target.channels.cache.get(parentId) : null;
            
            if (channel.parentId && !parentId) {
                log.warning(`Канал ${channel.name} не имеет категорию на исходном сервере!`);
            }
            
            const permissionOverwrites = [];
            for (const overwrite of channel.permissionOverwrites.cache.values()) {
                const targetId = overwrite.type === 'role' 
                    ? roleMap.get(overwrite.id) 
                    : overwrite.id;
                
                if (targetId) {
                    permissionOverwrites.push({
                        id: targetId,
                        type: overwrite.type,
                        allow: overwrite.allow,
                        deny: overwrite.deny
                    });
                }
            }
            
            await target.channels.create(channel.name, {
                type: 'GUILD_TEXT',
                parent: parent,
                topic: channel.topic || '',
                nsfw: channel.nsfw,
                position: channel.position,
                permissionOverwrites: permissionOverwrites,
                rateLimitPerUser: channel.rateLimitPerUser
            });
            
            log.success(`Создан текстовый канал: ${channel.name}`);
            await wait(CONFIG.CHANNEL_DELAY);
        } catch (err) {
            log.error(`Ошибка создания канала ${channel.name}: ${err.message}`);
        }
    }
    
    return textChannels.length;
}

function cleanup() {
    if (fs.existsSync(CONFIG.TEMP_DIR)) {
        const files = fs.readdirSync(CONFIG.TEMP_DIR);
        for (const file of files) {
            fs.unlinkSync(`${CONFIG.TEMP_DIR}/${file}`);
        }
        fs.rmdirSync(CONFIG.TEMP_DIR);
    }
}

async function main() {
    console.clear();
    
    console.log(gradientText(`
    ╔════════════════════════════════════════════════════════════╗
    ║                                                            ║
    ║     ║▌│█║▌│ █║▌│█│║▌║                                      ║ 
    ║        github.com/nodesize                                 ║ 
    ║                                                            ║
    ║                      N O D E S I Z E                       ║
    ║                    C L O N N E R   D I S C O R D           ║
    ║                                                            ║
    ╚════════════════════════════════════════════════════════════╝
    `));
    
    console.log(`\n\x1b[38;2;156;0;255m━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\x1b[0m\n`);
    
    const token = readline.question(gradientText('[1] Токен аккаунта: '), { hideEchoBack: true });
    const sourceId = readline.question(gradientText('[2] ID какого сервера крадем: '));
    const targetId = readline.question(gradientText('[3] ID куда крадем: '));
    
    console.log(`\n\x1b[38;2;156;0;255m━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\x1b[0m\n`);
    
    const client = new Client();
    
    client.on('ready', async () => {
        log.success(`Залогинен как ${client.user.tag}\n`);
        
        const sourceGuild = await client.guilds.fetch(sourceId);
        const targetGuild = await client.guilds.fetch(targetId);
        
        log.info(`Клонирование: ${sourceGuild.name} → ${targetGuild.name}\n`);
        
        await copyServerImages(sourceGuild, targetGuild);
        await cleanGuild(targetGuild);
        
        const roleMap = await copyRoles(sourceGuild, targetGuild);
        const categoryMap = await copyCategories(sourceGuild, targetGuild, roleMap);
        const channelsCount = await copyTextChannels(sourceGuild, targetGuild, roleMap, categoryMap);
        
        cleanup();
        
        console.log(`\n${COLORS.green}[+]${COLORS.reset} ${gradientText(`Готово! Склонировано ${channelsCount} каналов, ${roleMap.size} ролей`)}\n`);
        process.exit();
    });
    
    client.login(token);
}

main().catch(console.error);