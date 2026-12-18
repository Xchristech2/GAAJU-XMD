const axios = require('axios');

const SEARCH_API = 'https://api-abztech.apps.mistral.run/search/yts2';
const DOWNLOAD_API = 'https://api-abztech.apps.mistral.run/download/ytmp3';

async function playCommand(sock, chatId, message) {
    try {
        const text = message.message?.conversation || message.message?.extendedTextMessage?.text || '';
        const searchQuery = text.split(' ').slice(1).join(' ').trim();

        if (!searchQuery) {
            return await sock.sendMessage(chatId, {
                text: "*What song do you want to download?*"
            });
        }

        const isYoutubeUrl = /^(https?:\/\/)?(www\.)?(youtube\.com|youtu\.be)\/.+/.test(searchQuery);

        let urlYt;
        let videoTitle = 'audio';

        if (isYoutubeUrl) {
            urlYt = searchQuery;
        } else {
            const searchRes = await axios.get(
                `${SEARCH_API}?search=${encodeURIComponent(searchQuery)}`,
                { timeout: 30000 }
            );

            const results = searchRes.data?.data?.results;
            if (!searchRes.data?.status || !results || results.length === 0) {
                return await sock.sendMessage(chatId, {
                    text: "*No songs found!*"
                });
            }

            const video = results[0];
            urlYt = video.url;
            videoTitle = video.title || 'audio';
        }

        await sock.sendMessage(chatId, {
            text: "*Please wait your download is in progress*"
        });

        const response = await axios.get(
            `${DOWNLOAD_API}?url=${encodeURIComponent(urlYt)}`,
            { timeout: 30000 }
        );

        const data = response.data;

        const audioUrl = data?.downloadUrl || data?.download?.downloadUrl;
        if (!data?.status || !audioUrl) {
            return await sock.sendMessage(chatId, {
                text: "*Failed to fetch audio from the API. Please try again later.*"
            });
        }

        const title = data?.title || data?.download?.title || videoTitle;

        const audioResponse = await axios.get(audioUrl, {
            responseType: 'arraybuffer',
            timeout: 60000,
            maxContentLength: 16 * 1024 * 1024
        });

        const audioBuffer = Buffer.from(audioResponse.data);

        await sock.sendMessage(chatId, {
            audio: audioBuffer,
            mimetype: 'audio/mpeg',
            fileName: `${title}.mp3`
        }, { quoted: message });

    } catch (error) {
        console.error('Error in play command:', error);

        let errorMsg = "*Download failed. Please try again later.*";
        if (error.message?.includes('maxContentLength')) {
            errorMsg = "*File is too large for WhatsApp (16MB limit).*";
        } else if (error.code === 'ECONNABORTED') {
            errorMsg = "*Request timed out. Please try again.*";
        }

        await sock.sendMessage(chatId, { text: errorMsg });
    }
}

module.exports = playCommand;
