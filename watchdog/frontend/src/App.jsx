import React, { useState } from 'react';
import { Bell, UserCircle } from 'lucide-react';
import { NavLink } from 'react-router-dom';

import Header from './components/common/Header';
import Navigation from './components/common/Navigation';
import StickyAdd from './components/common/StickyAdd';
import Modal from './components/common/Modal';

export default function App() {
    const [modalTitle, setModalTitle] = useState(null);

    return (
        <div dir="ltr">
            <Header navigation={<Navigation />}>
                <NavLink
                    to="/notifications"
                    className="header-icon"
                    aria-label="Notifications"
                >
                    <Bell size={20} />
                </NavLink>

                <NavLink
                    to="/profile"
                    className="header-profile"
                >
                    <UserCircle size={20} />
                    Profile
                </NavLink>
            </Header>

            <StickyAdd
                onAddSubscription={() =>
                    setModalTitle('Add Subscription')
                }
                onAddProduct={() =>
                    setModalTitle('Add Product')
                }
            />

            <Modal
                isOpen={modalTitle !== null}
                onClose={() => setModalTitle(null)}
                title={modalTitle}
            >
                <p>Form coming soon.</p>
            </Modal>
        </div>
    );
}