import client from './client.js';

export async function listProducts() {
    return client.get('/products');
}

export async function getProductById(productId) {
    return client.get(`/products/${productId}`);
}

export async function createProduct(payload, attachments = [], options = {}) {
    const formData = new FormData();

    formData.append('name', payload.name.trim());
    formData.append('purchaseDate', payload.purchaseDate);

    if (payload.warrantyEndDate) {
        formData.append('warrantyEndDate', payload.warrantyEndDate);
    } else {
        formData.append('warrantyDurationValue', String(payload.warrantyDurationValue));
        formData.append('warrantyDurationUnit', payload.warrantyDurationUnit);
    }

    if (payload.storeName && payload.storeName.trim()) {
        formData.append('storeName', payload.storeName.trim());
    }

    if (payload.notes && payload.notes.trim()) {
        formData.append('notes', payload.notes.trim());
    }

    if (attachments.length > 0) {
        const types = [];
        for (const item of attachments) {
            formData.append('files', item.file);
            types.push(item.type || 'Receipt');
        }
        formData.append('documentTypes', JSON.stringify(types));
    }

    return client.post('/products', formData, {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
        ...(options.timeout !== undefined ? { timeout: options.timeout } : {}),
    });
}

export async function updateProduct(productId, payload) {
    return client.put(`/products/${productId}`, payload);
}

export async function addProductDocuments(productId, attachments = [], options = {}) {
    const formData = new FormData();
    const types = [];

    for (const item of attachments) {
        formData.append('files', item.file);
        types.push(item.type || 'Receipt');
    }

    formData.append('documentTypes', JSON.stringify(types));

    return client.post(`/products/${productId}/documents`, formData, {
        headers: {
            'Content-Type': 'multipart/form-data',
        },
        ...(options.timeout !== undefined ? { timeout: options.timeout } : {}),
    });
}

export async function deleteProductDocument(productId, docId) {
    return client.delete(`/products/${productId}/documents/${docId}`);
}

export async function deleteProduct(productId) {
    return client.delete(`/products/${productId}`);
}

export async function fetchDocumentBlob(productId, docId) {
    return client.get(`/products/${productId}/documents/${docId}/file`, {
        responseType: 'blob',
    });
}

export async function renameProductDocument(productId, docId, fileName) {
    return client.patch(`/products/${productId}/documents/${docId}`, {
        fileName
    });
}
