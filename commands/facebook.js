const axios = require('axios');

const DOWNLOAD_API = 'https://api.eliteprotech.site/download/facebook2';

const AXIOS_DEFAULTS = {
    timeout: 60000,
    headers: {
        'User-Agent': 'Mozilla/5.0',
        'Accept': 'application/json, text/plain, */*'
    }
};

async function tryRequest(getter, attempts = 3) {
    let lastError;

    for (let attempt = 1; attempt <= attempts; attempt++) {
        try {
            return await getter();
        } catch (error) {
            lastError = error;

            if (attempt < attempts) {
                await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
            }
        }
    }

    throw lastError;
}

async function getFacebookVideo(url) {
    const response = await tryRequest(() =>
        axios.get(DOWNLOAD_API, {
            ...AXIOS_DEFAULTS,
            params: { url }
        })
    );

    const data = response.data;

    if (!data?.status) {
        throw new Error('Facebook API returned an unsuccessful response');
    }

    const downloads = data.downloads || [];

    const selectedVideo =
        downloads.find(item => item.quality?.includes('360p')) ||
        downloads[0];

    const downloadUrl = selectedVideo?.link || data.video;

    if (!downloadUrl) {
        throw new Error('No Facebook video download URL found');
    }

    return {
        title: data.title || 'Facebook Video',
        thumbnail: data.thumbnail,
        quality: selectedVideo?.quality || data.quality || 'Unknown',
        filesize: data.filesize || 'Unknown',
        download: downloadUrl
    };
}

async function facebookCommand(sock, chatId, message) {
    try {
        const text =
            message.message?.conversation ||
            message.message?.extendedTextMessage?.text ||
            '';

        const url = text.trim().split(/\s+/).slice(1).join(' ').trim();

        if (!url) {
            return await sock.sendMessage(chatId, {
                text: '*Please provide a Facebook video URL.*\n\nExample: .fb https://www.facebook.com/...'
            }, { quoted: message });
        }

        if (!/^https?:\/\/(?:www\.|m\.|web\.)?facebook\.com\//i.test(url) &&
            !/^https?:\/\/(?:www\.)?fb\.watch\//i.test(url)) {
            return await sock.sendMessage(chatId, {
                text: '*That is not a valid Facebook video link.*'
            }, { quoted: message });
        }

        await sock.sendMessage(chatId, {
            react: {
                text: '🔄',
                key: message.key
            }
        });

        const videoData = await getFacebookVideo(url);

        const title = videoData.title
            .replace(/\s+/g, ' ')
            .trim();

        if (videoData.thumbnail) {
            await sock.sendMessage(chatId, {
                image: { url: videoData.thumbnail },
                caption: `🎬 *${title}*\n\n🎞 Quality: ${videoData.quality}\n📦 Size: ${videoData.filesize}\n\n⏳ Downloading video...`
            }, { quoted: message });
        }

        const fileName = title
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
            .slice(0, 100) || 'Facebook Video';

        await sock.sendMessage(chatId, {
            video: {
                url: videoData.download
            },
            mimetype: 'video/mp4',
            fileName: `${fileName}.mp4`,
            caption: `*${title}*\n\n🎞 Quality: ${videoData.quality}\n📦 Size: ${videoData.filesize}\n\n> *_Downloaded by EliteProTech_*`
        }, { quoted: message });

    } catch (error) {
        console.error('Facebook command error:', error.response?.data || error.message);

        let errorMessage = '❌ Failed to download Facebook video. Please try again later.';

        if (error.code === 'ECONNABORTED') {
            errorMessage = '❌ Request timed out. Please try again.';
        } else if (error.response?.status === 404) {
            errorMessage = '❌ Facebook video or download endpoint not found.';
        } else if (error.response?.status >= 500) {
            errorMessage = '❌ Download server is currently unavailable.';
        }

        await sock.sendMessage(chatId, {
            text: errorMessage
        }, { quoted: message });
    }
}

module.exports = facebookCommand;
